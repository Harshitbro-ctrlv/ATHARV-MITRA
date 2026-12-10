import type { Db } from "mongodb";
import { extractPdf } from "../rag/pdf";
import type { Edition, Passage } from "../rag/passages";

interface Source extends Edition {
  _id: string;
  rights: string;
  status: "processing" | "ready" | "review";
  pages?: number;
  reviewPages?: number[];
}
export async function importSource(
  db: Db,
  file: string,
  source: Omit<Edition, "contentHash">,
  rights: string,
) {
  if (
    !rights.trim() ||
    !source.id.trim() ||
    !source.title.trim() ||
    !source.language.trim()
  )
    throw new Error("Source metadata and reuse basis are required");
  const sources = db.collection<Source>("sourceDocuments");
  const passages = db.collection<Passage & { _id: string }>("libraryPassages");
  await passages.createIndex(
    { text: "text" },
    { default_language: "none", language_override: "stemmingLanguage" },
  );
  let pages = 0;
  const reviewPages: number[] = [];
  for await (const part of extractPdf(file, source)) {
    if (part.page === 1) {
      // Edition identifiers are immutable. A duplicate key rejects a conflicting revision.
      await sources.updateOne(
        {
          _id: source.id,
          contentHash: part.edition.contentHash,
          title: source.title,
          language: source.language,
          rights,
        },
        { $setOnInsert: { ...part.edition, status: "processing" } },
        { upsert: true },
      );
      const existing = await sources.findOne({
        _id: source.id,
        status: "ready",
      });
      if (existing) return existing;
    }
    if (part.passages.length) {
      await passages.bulkWrite(
        part.passages.map((p) => ({
          updateOne: {
            filter: { _id: p.id },
            update: { $setOnInsert: p },
            upsert: true,
          },
        })),
      );
    } else reviewPages.push(part.page);
    pages = part.page;
  }
  return sources.findOneAndUpdate(
    { _id: source.id },
    {
      $set: {
        pages,
        reviewPages,
        status: reviewPages.length ? "review" : "ready",
      },
    },
    { returnDocument: "after" },
  );
}
export async function searchLibrary(db: Db, q: string) {
  return db
    .collection("libraryPassages")
    .aggregate<Passage>(
      [
        { $match: { $text: { $search: q, $language: "none" } } },
        {
          $lookup: {
            from: "sourceDocuments",
            localField: "editionId",
            foreignField: "_id",
            as: "source",
          },
        },
        { $match: { "source.status": "ready" } },
        { $sort: { score: { $meta: "textScore" }, _id: 1 } },
        { $limit: 20 },
        {
          $project: {
            _id: 0,
            id: 1,
            editionId: 1,
            page: 1,
            text: 1,
            title: 1,
            language: 1,
          },
        },
      ],
      { maxTimeMS: 5000 },
    )
    .toArray();
}
