import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { safeEvidence } from "../chat/safety";
import { extractPdf } from "../rag/pdf";
import type { Edition, Passage } from "../rag/passages";

export const approvedSource = {
  status: "ready" as const,
  rights: /\S/,
  contentHash: /\S/,
};
export class ImportInProgress extends Error {}

interface Source extends Edition {
  _id: string;
  rights: string;
  status: "processing" | "ready" | "review" | "retired" | "failed";
  pages?: number;
  processedPages?: number;
  lease?: { token: string; expiresAt: Date };
  reviewPages?: number[];
  ocrConfidence?: Record<string, number | null>;
}
export async function importSource(
  db: Db,
  file: string,
  source: Omit<Edition, "contentHash">,
  rights: string,
  expectedHash?: string,
  verifiedBlankPages: number[] = [],
  excludedPages: number[] = [],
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
  const token = randomUUID();
  const owner = {
    _id: source.id,
    status: "processing" as const,
    "lease.token": token,
  };
  const expiresAt = () => new Date(Date.now() + 180_000);
  let claimed = false;
  let existing: Source | null = null;
  const blankPages = new Set(verifiedBlankPages);
  const excluded = new Set(excludedPages);
  let batch: {
    page: number;
    passages: Passage[];
    status: "extracted" | "ocr-review";
    ocrConfidence?: number | null;
  }[] = [];
  let lastCheckpoint = Date.now();
  async function flush() {
    if (!batch.length) return;
    const renewed = await sources.updateOne(owner, {
      $set: { "lease.expiresAt": expiresAt() },
    });
    if (!renewed.matchedCount) throw new Error("Edition import lease was lost");
    const writes = batch.flatMap((part) =>
      part.passages.map((p, ordinal) => ({
        updateOne: {
          filter: { _id: p.id },
          update: { $setOnInsert: { ...p, ordinal } },
          upsert: true,
        },
      })),
    );
    if (writes.length) await passages.bulkWrite(writes);
    const review = batch
      .filter(
        (part) =>
          !excluded.has(part.page) &&
          (part.status === "ocr-review" || !part.passages.length) &&
          !(blankPages.has(part.page) && !part.passages.length),
      )
      .map((part) => part.page);
    const scores = Object.fromEntries(
      batch.flatMap((part) =>
        part.ocrConfidence === undefined
          ? []
          : [["ocrConfidence." + part.page, part.ocrConfidence]],
      ),
    );
    const checkpoint = await sources.updateOne(owner, {
      $set: { processedPages: batch[batch.length - 1].page, ...scores },
      ...(review.length
        ? { $addToSet: { reviewPages: { $each: review } } }
        : {}),
    });
    if (!checkpoint.matchedCount)
      throw new Error("Edition import lease was lost");
    batch = [];
    lastCheckpoint = Date.now();
  }
  try {
    for await (const part of extractPdf(
      file,
      source,
      undefined,
      expectedHash,
      async (edition, pages) => {
        if (
          [...verifiedBlankPages, ...excludedPages].some(
            (page) =>
              !expectedHash ||
              !Number.isInteger(page) ||
              page < 1 ||
              page > pages,
          )
        )
          throw new Error("Invalid verified blank PDF page");
        const identity = {
          _id: source.id,
          contentHash: edition.contentHash,
          title: source.title,
          language: source.language,
          rights,
        };
        await sources.updateOne(
          { ...identity, status: { $ne: "retired" } },
          {
            $setOnInsert: {
              ...edition,
              status: "processing",
              processedPages: 0,
            },
          },
          { upsert: true },
        );
        existing = await sources.findOne({
          ...identity,
          $or: [
            { status: "ready" },
            { status: "review", "reviewPages.0": { $exists: true } },
          ],
        });
        if (existing) return pages + 1;
        const job = await sources.findOneAndUpdate(
          {
            ...identity,
            status: { $in: ["processing", "failed"] },
            $or: [
              { lease: { $exists: false } },
              { "lease.expiresAt": { $lte: new Date() } },
            ],
          },
          {
            $set: {
              pages,
              status: "processing",
              lease: { token, expiresAt: expiresAt() },
            },
          },
          { returnDocument: "after" },
        );
        if (!job)
          throw new ImportInProgress("Edition already has an active import");
        claimed = true;
        return (job.processedPages ?? 0) + 1;
      },
    )) {
      batch.push(excluded.has(part.page) ? { ...part, passages: [] } : part);
      if (batch.length >= 16 || Date.now() - lastCheckpoint >= 60000)
        await flush();
    }
    await flush();
    if (existing) return existing;
    return await sources.findOneAndUpdate(
      { ...owner, $expr: { $eq: ["$processedPages", "$pages"] } },
      [
        {
          $set: {
            status: {
              $cond: [
                { $gt: [{ $size: { $ifNull: ["$reviewPages", []] } }, 0] },
                "review",
                "ready",
              ],
            },
          },
        },
        { $unset: "lease" },
      ],
      { returnDocument: "after" },
    );
  } catch (error) {
    if (claimed)
      await sources.updateOne(owner, {
        $set: { status: "failed" },
        $unset: { lease: "" },
      });
    throw error;
  } finally {
    // A concurrent retirement can run while Poppler is extracting a later page.
    if (
      claimed &&
      (await sources.findOne(
        { _id: source.id, status: "retired" },
        { projection: { _id: 1 } },
      ))
    )
      await passages.deleteMany({ editionId: source.id });
  }
}
export async function searchLibrary(
  db: Db,
  q: string,
  editions: string[] = [],
) {
  if (
    !(await db
      .collection("sourceDocuments")
      .findOne(approvedSource, { projection: { _id: 1 } }))
  )
    return [];
  const matches = await db
    .collection("libraryPassages")
    .aggregate<Passage>(
      [
        {
          $match: {
            $text: { $search: q, $language: "none" },
            ...(editions.length ? { editionId: { $in: editions } } : {}),
          },
        },
        {
          $lookup: {
            from: "sourceDocuments",
            localField: "editionId",
            foreignField: "_id",
            as: "source",
          },
        },
        { $match: { source: { $elemMatch: approvedSource } } },
        { $sort: { score: { $meta: "textScore" }, _id: 1 } },
        { $limit: 60 },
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
  return matches.filter((passage) => safeEvidence(passage.text));
}
