import type { Db } from "mongodb";
import { setTimeout as delay } from "node:timers/promises";
import { libraryPassageSchema, type LibraryPassage } from "@atharv/contracts";
import { approvedSource as eligible, searchLibrary } from "../library/store";
import { publicationHash, sourceScope } from "../library/governance";
import { safeEvidence, type Language } from "../chat/safety";
import { searchStarterNotes } from "../library/starter-notes";
import { MongoVectorIndex } from "./mongo-vector";
import { indexPassages, retrieve, type Passage } from "./passages";
import {
  HttpEmbeddings,
  ProviderRateLimitError,
  QdrantIndex,
  semanticConfig,
  semanticConfigured,
  type Config,
  type SourceRevision,
} from "./providers";

function vectorIndex(db: Db, config: Config, sources: SourceRevision[]) {
  return config.backend === "mongodb"
    ? new MongoVectorIndex(db, config, sources)
    : new QdrantIndex(config, sources);
}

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
export async function indexReadySources(
  db: Db,
  editionId?: string,
  options: {
    batchIntervalMs?: number;
    onProgress?: (progress: {
      indexed: number;
      reused: number;
      editionId: string;
    }) => void;
  } = {},
) {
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
  let lastEmbedding = 0;
  try {
    for await (const source of cursor) {
      if (
        config.gemini &&
        (await publicationHash(source._id)) !== source.contentHash
      )
        continue;
      const index = vectorIndex(db, config, [source]);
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
        if (missing.length) {
          const interval = options.batchIntervalMs ?? 0;
          const wait = interval - (Date.now() - lastEmbedding);
          if (wait > 0) await delay(wait);
          for (let attempt = 0; ; attempt++) {
            if (
              !(await sources.findOne(guard, { projection: { _id: 1 } })) ||
              (config.gemini &&
                (await publicationHash(source._id)) !== source.contentHash)
            )
              throw new Error("Source eligibility changed during indexing");
            try {
              lastEmbedding = Date.now();
              await indexPassages(missing, embeddings, index);
              break;
            } catch (error) {
              if (error instanceof ProviderRateLimitError && error.dailyQuota)
                throw error;
              const rateLimited =
                error instanceof Error &&
                error.message.includes("Embedding provider returned HTTP 429");
              const connectionFailed =
                error instanceof Error &&
                error.message === "Embedding provider connection failed";
              if (
                !interval ||
                attempt >= 2 ||
                (!rateLimited && !connectionFailed)
              )
                throw error;
              await delay(Math.max(interval, rateLimited ? 65000 : 15000));
            }
          }
        }
        indexed += missing.length;
        reused += batch.length - missing.length;
        total += batch.length;
        options.onProgress?.({ indexed, reused, editionId: source._id });
      }
      const chunks = passages
        .find({ editionId: source._id })
        .sort({ _id: 1 })
        .batchSize(32);
      let batch: Passage[] = [];
      try {
        for await (const row of chunks) {
          if (!safeEvidence(row.text)) continue;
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

export async function deleteEditionVectors(db: Db, editionId: string) {
  // MongoDB vectors are private copies of passages, so remove them even in lexical mode.
  await db
    .collection(process.env.MONGODB_VECTOR_COLLECTION || "atharv_vectors")
    .deleteMany({ editionId });
  if (semanticConfigured()) {
    const config = semanticConfig();
    if (config.backend === "qdrant")
      await new QdrantIndex(config, []).deleteEdition(editionId);
  }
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

const equivalentTerms = [
  ["dinacharya", "daily routine", "दिनचर्या"],
  ["ritucharya", "seasonal routine", "ऋतुचर्या"],
  ["ahara", "diet", "आहार"],
  ["nidra", "sleep", "नींद", "निद्रा"],
  ["vyayama", "exercise", "व्यायाम"],
  ["yoga", "योग"],
  ["pachana", "digestion", "पाचन"],
  ["dosha", "doshas", "tridosha", "vata", "pitta", "kapha"],
  [
    "eight limbs",
    "ashtanga",
    "yama",
    "niyama",
    "pranayama",
    "pratyahara",
    "dharana",
    "dhyana",
    "samadhi",
  ],
];

function searchTerms(query: string) {
  // The edition title occurs in page footers. Give the actual topic priority.
  const focused = query.replace(/\batharva[\s-]*veda\b|अथर्व\s*वेद/giu, " ");
  const terms = new Set(lexicalTerms(focused));
  if (!terms.size) for (const term of lexicalTerms(query)) terms.add(term);
  for (const group of equivalentTerms)
    if (
      group.some((alias) =>
        alias.includes(" ")
          ? query.toLowerCase().includes(alias)
          : terms.has(alias),
      )
    )
      for (const alias of group)
        for (const term of lexicalTerms(alias)) terms.add(term);
  return [...terms].sort();
}

function fuseRankings(rankings: LibraryPassage[][]) {
  const merged = new Map<string, { passage: LibraryPassage; score: number }>();
  for (const ranking of rankings)
    ranking.forEach((passage, rank) => {
      const score = (merged.get(passage.id)?.score ?? 0) + 1 / (61 + rank);
      merged.set(passage.id, { passage, score });
    });
  return [...merged.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map(({ passage }) => passage);
}

export async function searchEvidence(
  db: Db,
  query: string,
  starterLanguage?: Language,
  plannedPhrase?: string,
): Promise<LibraryPassage[]> {
  const q = query.normalize("NFC").replace(/\s+/gu, " ").trim();
  if (!q) return [];
  const scope = sourceScope(q);
  const fallback = () =>
    starterLanguage && !scope.editions.length
      ? searchStarterNotes(q, starterLanguage)
      : [];
  const phrase = plannedPhrase?.normalize("NFC").replace(/\s+/gu, " ").trim();
  const usablePhrase =
    phrase && phrase.length <= 200 && safeEvidence(phrase) ? phrase : undefined;
  const searches = [
    ...new Set([
      searchTerms(scope.topic).join(" "),
      ...(usablePhrase
        ? [searchTerms(sourceScope(usablePhrase).topic).join(" ")]
        : []),
    ]),
  ].filter(Boolean);
  let lexicalRankings = await Promise.all(
    searches.map(async (terms) => {
      const wanted = new Set(terms.split(" "));
      const matches = (await searchLibrary(db, terms, scope.editions)).filter(
        (p) => lexicalTerms(p.text).some((term) => wanted.has(term)),
      );
      if (!scope.editions.length) return matches;
      const score = (passage: LibraryPassage) =>
        new Set(lexicalTerms(passage.text).filter((term) => wanted.has(term)))
          .size;
      return matches.sort((a, b) => score(b) - score(a));
    }),
  );
  const lexical = lexicalRankings.flat();
  if (process.env.AI_PROVIDER === "gemini" && lexical.length) {
    const editions = [...new Set(lexical.map((p) => p.editionId))];
    const records = await db
      .collection<IndexedEdition>("sourceDocuments")
      .find({ ...eligible, _id: { $in: editions } })
      .toArray();
    const allowed = new Set<string>();
    for (const record of records)
      if ((await publicationHash(record._id)) === record.contentHash)
        allowed.add(record._id);
    lexicalRankings = lexicalRankings.map((ranking) =>
      ranking.filter((p) => allowed.has(p.editionId)),
    );
  }
  const keywordHits = fuseRankings(lexicalRankings);
  if (!semanticConfigured())
    return keywordHits.length ? keywordHits : fallback();
  const config = semanticConfig();
  const filter = published(config.profile);
  let sources = await db
    .collection<IndexedEdition>("sourceDocuments")
    .find(
      {
        ...filter,
        ...(scope.editions.length ? { _id: { $in: scope.editions } } : {}),
      },
      {
        projection: { _id: 1, contentHash: 1 },
      },
    )
    .toArray();
  if (process.env.AI_PROVIDER === "gemini") {
    const allowed = await Promise.all(
      sources.map(
        async (source) =>
          (await publicationHash(source._id)) === source.contentHash,
      ),
    );
    sources = sources.filter((_, index) => allowed[index]);
  }
  let hits: Passage[];
  try {
    hits = await retrieve(
      usablePhrase
        ? `${scope.topic}\n${sourceScope(usablePhrase).topic}`
        : scope.topic,
      sources.map((s) => s._id),
      new HttpEmbeddings(config, true),
      vectorIndex(db, config, sources),
      config.threshold,
    );
  } catch {
    // Temporary embedding or vector-service failure can still use approved keyword evidence.
    return keywordHits.length ? keywordHits : fallback();
  }
  if (!hits.length) return keywordHits.length ? keywordHits : fallback();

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
  const dense = hits.flatMap((hit) => {
    const row = rows.get(hit.id);
    if (
      !row ||
      !safeEvidence(row.text) ||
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
  const merged = fuseRankings([dense, ...lexicalRankings]);
  return merged.length ? merged : fallback();
}

export async function evidenceHealth(db: Db) {
  const sources = db.collection<IndexedEdition>("sourceDocuments");
  const readyEditions = await sources.countDocuments(eligible);
  if (!semanticConfigured()) return { mode: "lexical", readyEditions };
  const config = semanticConfig();
  const embeddings = new HttpEmbeddings(config);
  const [collection, publishedEditions] = await Promise.all([
    vectorIndex(db, config, []).info(),
    sources.countDocuments(published(config.profile)),
    embeddings.embed(["health check"]),
  ]);
  return {
    mode: "semantic",
    backend: config.backend,
    model: config.model,
    dimensions: config.dimensions,
    collection,
    readyEditions,
    publishedEditions,
    probe: embeddings.usage(),
  };
}
