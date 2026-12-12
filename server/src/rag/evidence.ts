import type { Db } from "mongodb";
import { libraryPassageSchema } from "@atharv/contracts";
import { approvedSource as eligible, searchLibrary } from "../library/store";
import { indexPassages, retrieve, type Passage } from "./passages";
import {
  HttpEmbeddings,
  QdrantIndex,
  semanticConfig,
  semanticConfigured,
} from "./providers";

interface IndexedEdition {
  _id: string;
  contentHash: string;
  rights: string;
  status: string;
  semanticIndex?: {
    profile: string;
    contentHash: string;
    passages: number;
    indexedAt: Date;
  };
}

function published(profile: string) {
  return {
    ...eligible,
    "semanticIndex.profile": profile,
    $expr: { $eq: ["$contentHash", "$semanticIndex.contentHash"] },
  };
}

// A ready immutable edition is published to semantic search only after the last acknowledged batch.
export async function indexReadySources(db: Db, editionId?: string) {
  const config = semanticConfig();
  const sources = db.collection<IndexedEdition>("sourceDocuments");
  const passages = db.collection<Passage & { _id: string }>("libraryPassages");
  const embeddings = new HttpEmbeddings(config);
  const cursor = sources.find(
    { ...eligible, ...(editionId && { _id: editionId }) },
    { projection: { _id: 1, contentHash: 1 } },
  );
  let editions = 0,
    indexed = 0,
    reused = 0;
  let prepared = false;
  try {
    for await (const source of cursor) {
      const index = new QdrantIndex(config, [source]);
      if (!prepared) {
        await index.prepare();
        await passages.createIndex({ editionId: 1, _id: 1 });
        prepared = true;
      }
      const guard = {
        ...eligible,
        _id: source._id,
        contentHash: source.contentHash,
      };
      let total = 0;
      async function processBatch(batch: Passage[]) {
        if (!(await sources.findOne(guard, { projection: { _id: 1 } })))
          throw new Error("Source eligibility changed during indexing");
        const missing = await index.missing(batch);
        await indexPassages(missing, embeddings, index);
        indexed += missing.length;
        reused += batch.length - missing.length;
        total += batch.length;
      }
      const chunks = passages
        .find({ editionId: source._id })
        .sort({ _id: 1 })
        .batchSize(32);
      let batch: Passage[] = [];
      try {
        for await (const row of chunks) {
          batch.push(libraryPassageSchema.parse(row));
          if (batch.length === 32) {
            await processBatch(batch);
            batch = [];
          }
        }
        if (batch.length) await processBatch(batch);
      } finally {
        await chunks.close();
        // A retirement may finish while an embedding request or an upsert is in flight.
        if (
          await sources.findOne(
            { _id: source._id, status: "retired" },
            { projection: { _id: 1 } },
          )
        )
          await index.deleteEdition(source._id);
      }
      if (!total) throw new Error("Ready edition has no passages");
      const activation = await sources.updateOne(guard, {
        $set: {
          semanticIndex: {
            profile: config.profile,
            contentHash: source.contentHash,
            passages: total,
            indexedAt: new Date(),
          },
        },
      });
      if (!activation.matchedCount)
        throw new Error("Source eligibility changed during indexing");
      editions++;
    }
  } finally {
    await cursor.close();
  }
  return { editions, indexed, reused, ...embeddings.usage() };
}

export async function deleteEditionVectors(editionId: string) {
  if (semanticConfigured())
    await new QdrantIndex(semanticConfig(), []).deleteEdition(editionId);
}

const questionWords = new Set(
  (
    "a an and are as at be by can could did do does for from had has have how i in into is it its me of on or our say says " +
    "should tell that the their there these this those to was we were what when where which who why will with would you your " +
    "according about describe described explain mention mentions passage passages question source sources text texts " +
    "अथवा अब और इस इसे इसके उस उसे उनके एक कब कर करता करती करने करें क्या क्यों किस किसका किसकी किसके किसमें " +
    "कौन कैसे का की कि भी के को कुछ चाहिए जो तथा तो था थी थे दिया द्वारा पर बताए बताएं बताइए बताता बारे में मुझे मैं " +
    "यह यहाँ या ये वह विचार से हम है हैं हो होता होती"
  ).split(/\s+/u),
);

function lexicalTerms(text: string) {
  return (
    text.toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*/gu) ?? []
  ).filter((term) => !questionWords.has(term));
}

export async function searchEvidence(
  db: Db,
  query: string,
): Promise<Passage[]> {
  const q = query.normalize("NFC").replace(/\s+/gu, " ").trim();
  if (!q) return [];
  if (!semanticConfigured()) {
    const terms = new Set(lexicalTerms(q));
    if (!terms.size) return [];
    const passages = await searchLibrary(db, [...terms].join(" "));
    return passages
      .filter((p) => lexicalTerms(p.text).some((term) => terms.has(term)))
      .slice(0, 5);
  }
  const config = semanticConfig();
  const filter = published(config.profile);
  const sources = await db
    .collection<IndexedEdition>("sourceDocuments")
    .find(filter, {
      projection: { _id: 1, contentHash: 1 },
    })
    .toArray();
  const hits = await retrieve(
    q,
    sources.map((s) => s._id),
    new HttpEmbeddings(config),
    new QdrantIndex(config, sources),
    config.threshold,
  );
  if (!hits.length) return [];

  // Recheck withdrawal, revision and canonical text after both remote calls have finished.
  const canonical = await db
    .collection("libraryPassages")
    .aggregate<Passage & { contentHash: string }>(
      [
        { $match: { _id: { $in: hits.map((h) => h.id) } } },
        {
          $lookup: {
            from: "sourceDocuments",
            localField: "editionId",
            foreignField: "_id",
            pipeline: [{ $match: filter }, { $project: { contentHash: 1 } }],
            as: "sources",
          },
        },
        { $unwind: "$sources" },
        { $set: { contentHash: "$sources.contentHash" } },
      ],
      { maxTimeMS: 5000 },
    )
    .toArray();
  const revisions = new Map(sources.map((s) => [s._id, s.contentHash]));
  const rows = new Map(canonical.map((p) => [p.id, p]));
  return hits.flatMap((hit) => {
    const row = rows.get(hit.id);
    if (
      !row ||
      row.editionId !== hit.editionId ||
      row.contentHash !== revisions.get(row.editionId) ||
      row.text !== hit.text ||
      row.page !== hit.page ||
      row.title !== hit.title ||
      row.language !== hit.language
    )
      return [];
    return [libraryPassageSchema.parse(row)];
  });
}

export async function evidenceHealth(db: Db) {
  const sources = db.collection<IndexedEdition>("sourceDocuments");
  const readyEditions = await sources.countDocuments(eligible);
  if (!semanticConfigured()) return { mode: "lexical", readyEditions };
  const config = semanticConfig();
  const embeddings = new HttpEmbeddings(config);
  const [collection, publishedEditions] = await Promise.all([
    new QdrantIndex(config, []).info(),
    sources.countDocuments(published(config.profile)),
    embeddings.embed(["health check"]),
  ]);
  return {
    mode: "semantic",
    model: config.model,
    dimensions: config.dimensions,
    collection,
    readyEditions,
    publishedEditions,
    probe: embeddings.usage(),
  };
}
