import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { Router, raw } from "express";
import { MongoServerError, ObjectId, type Db } from "mongodb";
import { z } from "zod";
import { editionApprovalSchema, maxPdfBytes } from "@atharv/contracts";
import { fail } from "../auth/routes";
import type { Database } from "../auth/database";
import {
  approvedSource,
  importSource,
  ImportInProgress,
} from "../library/store";
import { publicationApproval } from "../library/governance";
import { indexReadySources, deleteEditionVectors } from "../rag/evidence";
import { semanticConfigured } from "../rag/providers";

const execute = promisify(execFile);
const MAX_TIME = { maxTimeMS: 8000 };
const objectId = z.string().regex(/^[0-9a-f]{24}$/);
const sourceKey = z.string().min(1).max(256);
const readPage = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  after: z.string().max(1500).optional(),
});
const encodeCursor = (id: string) => Buffer.from(id).toString("base64url");
const listOptions = (input: unknown, ids: z.ZodType<string>) => {
  const parsed = readPage.safeParse(input);
  if (!parsed.success) return;
  const { after, limit } = parsed.data;
  if (after === undefined) return { limit };
  const value = Buffer.from(after, "base64url").toString("utf8");
  if (after === encodeCursor(value) && ids.safeParse(value).success)
    return { after: value, limit };
};
function page<T>(rows: T[], limit: number, id: (item: T) => string) {
  const items = rows.slice(0, limit);
  return {
    items,
    next:
      rows.length > limit ? encodeCursor(id(items[items.length - 1])) : null,
  };
}
const serverless = () =>
  Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
let binaries: Promise<boolean> | undefined;
async function capability() {
  if (serverless())
    return {
      uploadAvailable: false,
      uploadMessage: "Run PDF imports on the persistent API host.",
    };
  binaries ??= Promise.all(
    ["pdfinfo", "pdftotext"].map((cmd) =>
      execute(cmd, ["-v"], { timeout: 3000 }),
    ),
  ).then(
    () => true,
    () => false,
  );
  const uploadAvailable = await binaries;
  return {
    uploadAvailable,
    uploadMessage: uploadAvailable
      ? ""
      : "Install Poppler on the API host to import PDFs.",
  };
}
const sourceFields = {
  _id: 1,
  title: 1,
  language: 1,
  rights: 1,
  status: 1,
  pages: 1,
  processedPages: 1,
  reviewCount: { $size: { $ifNull: ["$reviewPages", []] } },
  indexedAt: { $ifNull: ["$semanticIndex.indexedAt", null] },
};
function sources(db: Db) {
  return db.collection<{ _id: string; status: string }>("sourceDocuments");
}
async function textIndex(db: Db) {
  try {
    return (
      await db.collection("libraryPassages").listIndexes().toArray()
    ).some((index) => index.weights?.text === 1);
  } catch (error) {
    if (error instanceof MongoServerError && error.code === 26) return false;
    throw error;
  }
}

let working = false;
export function adminRoutes(connection: Database) {
  const router = Router();
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!res.locals.user)
      return fail(res, 401, "INVALID_SESSION", "Sign in again");
    if (res.locals.user.role !== "admin")
      return fail(res, 403, "FORBIDDEN", "Administrator access required");
    next();
  });
  router.get(["/dashboard", "/analytics"], async (_req, res) => {
    const db = connection.client.db();
    const conversations = db.collection("conversations");
    const [
      users,
      chats,
      turnCounts,
      readyDocuments,
      passages,
      indexed,
      availability,
    ] = await Promise.all([
      connection.users.countDocuments({}, MAX_TIME),
      conversations.countDocuments({}, MAX_TIME),
      conversations
        .aggregate(
          [
            { $unwind: "$turns" },
            {
              $group: {
                _id: null,
                turns: { $sum: 1 },
                helpful: {
                  $sum: {
                    $cond: [{ $eq: ["$turns.feedback.rating", "up"] }, 1, 0],
                  },
                },
                unhelpful: {
                  $sum: {
                    $cond: [{ $eq: ["$turns.feedback.rating", "down"] }, 1, 0],
                  },
                },
              },
            },
          ],
          MAX_TIME,
        )
        .toArray(),
      sources(db).countDocuments(approvedSource, MAX_TIME),
      db.collection("libraryPassages").countDocuments({}, MAX_TIME),
      textIndex(db),
      capability(),
    ]);
    const totals = turnCounts[0];
    res.json({
      success: true,
      data: {
        users,
        conversations: chats,
        turns: totals?.turns ?? 0,
        helpful: totals?.helpful ?? 0,
        unhelpful: totals?.unhelpful ?? 0,
        readyDocuments,
        passages,
        textIndex: indexed,
        semanticAvailable: !serverless() && semanticConfigured(),
        ...availability,
      },
    });
  });
  router.get("/users", async (req, res) => {
    const options = listOptions(req.query, objectId);
    if (!options) return fail(res, 400, "INVALID_INPUT", "Invalid page");
    const rows = await connection.users
      .find(
        options.after ? { _id: { $lt: new ObjectId(options.after) } } : {},
        {
          projection: { name: 1, email: 1, role: 1, createdAt: 1 },
          ...MAX_TIME,
        },
      )
      .sort({ _id: -1 })
      .limit(options.limit + 1)
      .toArray();
    res.json({
      success: true,
      data: page(rows, options.limit, (row) => row._id.toHexString()),
    });
  });
  router.get("/feedback", async (req, res) => {
    const options = listOptions(req.query, objectId);
    if (!options) return fail(res, 400, "INVALID_INPUT", "Invalid page");
    const rows = await connection.client
      .db()
      .collection("conversations")
      .aggregate(
        [
          { $match: { "turns.feedback.rating": { $in: ["up", "down"] } } },
          { $unwind: "$turns" },
          {
            $match: {
              "turns.feedback.rating": { $in: ["up", "down"] },
              ...(options.after ? { "turns.id": { $lt: options.after } } : {}),
            },
          },
          {
            $project: {
              _id: 0,
              conversationId: { $toString: "$_id" },
              turnId: "$turns.id",
              rating: "$turns.feedback.rating",
              feedbackText: "$turns.feedback.feedbackText",
              createdAt: "$turns.feedback.createdAt",
            },
          },
          { $sort: { turnId: -1 } },
          { $limit: options.limit + 1 },
        ],
        MAX_TIME,
      )
      .toArray();
    res.json({
      success: true,
      data: page(rows, options.limit, (row) => row.turnId),
    });
  });
  router.get("/documents", async (req, res) => {
    const options = listOptions(req.query, sourceKey);
    if (!options) return fail(res, 400, "INVALID_INPUT", "Invalid page");
    const rows = await sources(connection.client.db())
      .aggregate(
        [
          ...(options.after
            ? [{ $match: { _id: { $gt: options.after } } }]
            : []),
          { $sort: { _id: 1 } },
          { $limit: options.limit + 1 },
          { $project: sourceFields },
        ],
        MAX_TIME,
      )
      .toArray();
    res.json({
      success: true,
      data: page(rows, options.limit, (row) => row._id),
    });
  });
  router.post("/documents", async (req, res) => {
    const available = await capability();
    if (!available.uploadAvailable)
      return fail(res, 503, "IMPORT_UNAVAILABLE", available.uploadMessage);
    if (
      !req.is("application/pdf") ||
      (req.get("content-encoding") || "identity") !== "identity"
    )
      return fail(res, 415, "INVALID_MEDIA", "Send an uncompressed PDF");
    let metadata: unknown;
    try {
      metadata = JSON.parse(
        decodeURIComponent(req.get("X-Edition-Metadata") || ""),
      );
    } catch {
      /* Invalid metadata is rejected below. */
    }
    const parsed = editionApprovalSchema.safeParse(metadata);
    if (!parsed.success)
      return fail(
        res,
        400,
        "INVALID_INPUT",
        "Supply edition metadata and confirm permission to index and serve excerpts",
      );
    if (working)
      return fail(
        res,
        429,
        "IMPORT_BUSY",
        "Another edition is being processed. Try again later.",
      );
    working = true;
    let dir: string | undefined;
    try {
      await new Promise<void>((resolve, reject) =>
        raw({ type: "application/pdf", inflate: false, limit: maxPdfBytes })(
          req,
          res,
          (e) => (e ? reject(e) : resolve()),
        ),
      );
      if (
        !Buffer.isBuffer(req.body) ||
        req.body.subarray(0, 5).toString() !== "%PDF-"
      )
        return fail(res, 415, "INVALID_MEDIA", "Expected PDF bytes");
      dir = await mkdtemp(join(tmpdir(), "atharv-source-"));
      const file = join(dir, "source.pdf");
      await writeFile(file, req.body, { mode: 0o600, flag: "wx" });
      const { id, title, language, rights } = parsed.data;
      const db = connection.client.db();
      let result;
      try {
        const approval = await publicationApproval(id, { title, language });
        if (!approval?.sha256)
          return fail(
            res,
            422,
            "SOURCE_NOT_APPROVED",
            "This edition has no matching corpus publication approval.",
          );
        result = await importSource(
          db,
          file,
          { id, title, language },
          rights,
          approval.sha256,
          approval.verifiedBlankPages,
          approval.excludedPages,
        );
      } catch (error) {
        if (error instanceof ImportInProgress)
          return fail(res, 409, "IMPORT_IN_PROGRESS", error.message);
        if (error instanceof MongoServerError && error.code === 11000)
          return fail(
            res,
            409,
            "EDITION_CONFLICT",
            "This edition ID is reserved for another revision or retired",
          );
        if (error instanceof MongoServerError) throw error;
        if (
          error instanceof Error &&
          (error.message.includes("PDF") || "cmd" in error)
        )
          return fail(
            res,
            422,
            "INVALID_PDF",
            "PDF extraction failed. Check the file and retry.",
          );
        throw error;
      }
      if (!result)
        return fail(
          res,
          409,
          "EDITION_CONFLICT",
          "The edition was retired during processing",
        );
      if (result.status === "ready" && semanticConfigured()) {
        try {
          await indexReadySources(db, id);
        } catch {
          return fail(
            res,
            503,
            "INDEX_UNAVAILABLE",
            "PDF imported. Retry semantic indexing when the providers are available.",
          );
        }
      }
      const [row] = await sources(db)
        .aggregate([{ $match: { _id: id } }, { $project: sourceFields }])
        .toArray();
      res.status(201).json({ success: true, data: row });
    } finally {
      working = false;
      if (dir) await rm(dir, { recursive: true, force: true });
    }
  });
  router.get("/documents/:id/review", async (req, res) => {
    const { id } = req.params;
    const input = z
      .strictObject({
        offset: z.coerce.number().int().min(0).max(100000).default(0),
      })
      .safeParse(req.query);
    if (!sourceKey.safeParse(id).success || !input.success)
      return fail(res, 400, "INVALID_INPUT", "Invalid review page");
    const db = connection.client.db();
    const record = await db
      .collection<{
        _id: string;
        status: string;
        reviewPages: number[];
        ocrConfidence?: Record<string, number | null>;
      }>("sourceDocuments")
      .findOne(
        { _id: id, status: "review" },
        { projection: { reviewPages: { $slice: 1 }, ocrConfidence: 1 } },
      );
    const page = record?.reviewPages?.[0];
    if (!page)
      return fail(res, 404, "NOT_FOUND", "There are no pages awaiting review");
    const rows = await db
      .collection("libraryPassages")
      .find({ editionId: id, page }, { projection: { text: 1 }, ...MAX_TIME })
      .sort({ ordinal: 1, _id: 1 })
      .skip(input.data.offset)
      .limit(11)
      .toArray();
    res.json({
      success: true,
      data: {
        page,
        ocrConfidence: record?.ocrConfidence?.[page] ?? null,
        chunks: rows.slice(0, 10).map((row) => row.text),
        more: rows.length > 10,
      },
    });
  });
  router.post("/documents/:id/review", async (req, res) => {
    const { id } = req.params;
    const parsed = z
      .strictObject({ page: z.number().int().min(1).max(5000) })
      .safeParse(req.body);
    if (!sourceKey.safeParse(id).success || !parsed.success)
      return fail(res, 400, "INVALID_INPUT", "Invalid review page");
    const page = parsed.data.page;
    const db = connection.client.db();
    if (
      !(await db
        .collection("libraryPassages")
        .findOne(
          { editionId: id, page, text: /\S/ },
          { projection: { _id: 1 } },
        ))
    )
      return fail(
        res,
        409,
        "EMPTY_PAGE",
        "Supply a corrected edition with readable page text",
      );
    const result = await sources(db).updateOne(
      {
        _id: id,
        status: "review",
        "reviewPages.0": page,
        rights: /\S/,
        contentHash: /\S/,
      },
      [
        {
          $set: {
            reviewPages: {
              $filter: {
                input: "$reviewPages",
                cond: { $ne: ["$$this", page] },
              },
            },
          },
        },
        {
          $set: {
            status: {
              $cond: [
                { $eq: [{ $size: "$reviewPages" }, 0] },
                "ready",
                "review",
              ],
            },
          },
        },
      ],
    );
    if (!result.matchedCount)
      return fail(res, 409, "REVIEW_CHANGED", "Reload the edition review");
    res.json({ success: true, data: null });
  });
  router.post("/documents/:id/process", async (req, res) => {
    const { id } = req.params;
    if (!sourceKey.safeParse(id).success)
      return fail(res, 400, "INVALID_INPUT", "Invalid edition ID");
    if (serverless() || !semanticConfigured())
      return fail(
        res,
        503,
        "INDEX_UNAVAILABLE",
        "Configure semantic indexing on a persistent API host",
      );
    const db = connection.client.db();
    if (!(await sources(db).findOne({ _id: id, ...approvedSource })))
      return fail(res, 404, "NOT_READY", "Ready edition not found");
    if (working)
      return fail(
        res,
        429,
        "IMPORT_BUSY",
        "Another edition is being processed. Try again later.",
      );
    working = true;
    try {
      await indexReadySources(db, id);
    } catch {
      return fail(
        res,
        503,
        "INDEX_UNAVAILABLE",
        "Semantic indexing failed. Check provider availability and retry.",
      );
    } finally {
      working = false;
    }
    res.json({ success: true, data: null });
  });
  router.delete("/documents/:id", async (req, res) => {
    const { id } = req.params;
    if (!sourceKey.safeParse(id).success)
      return fail(res, 400, "INVALID_INPUT", "Invalid edition ID");
    const db = connection.client.db();
    const result = await sources(db).updateOne(
      { _id: id },
      { $set: { status: "retired" }, $unset: { semanticIndex: "" } },
    );
    if (!result.matchedCount)
      return fail(res, 404, "NOT_FOUND", "Edition not found");
    await db.collection("libraryPassages").deleteMany({ editionId: id });
    try {
      await deleteEditionVectors(db, id);
    } catch {
      return fail(
        res,
        503,
        "INDEX_UNAVAILABLE",
        "Edition retired. Retry removal to finish vector cleanup.",
      );
    }
    res.json({ success: true, data: null });
  });
  return router;
}
