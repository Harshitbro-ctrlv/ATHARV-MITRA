import { approvedSource } from "./store";
import { safeEvidence } from "../chat/safety";
import { Router } from "express";
import type { Db } from "mongodb";
import { fail } from "../auth/routes";
export function libraryRoutes(db: Db) {
  const router = Router();
  const project = { _id: 0, id: 1, title: 1, language: 1, pages: 1 };
  const documents = db.collection<{ _id: string; status: string }>(
    "sourceDocuments",
  );
  const passages = db.collection<{
    _id: string;
    editionId: string;
    text: string;
  }>("libraryPassages");
  router.get("/documents", async (req, res) => {
    const after = typeof req.query.after === "string" ? req.query.after : "";
    res.json({
      success: true,
      data: await documents
        .find(
          { ...approvedSource, _id: { $gt: after } },
          { projection: project },
        )
        .sort({ _id: 1 })
        .limit(50)
        .toArray(),
    });
  });
  router.get("/documents/:id", async (req, res) => {
    const value = await documents.findOne(
      { _id: req.params.id, ...approvedSource },
      { projection: project },
    );
    if (!value) return fail(res, 404, "NOT_FOUND", "Edition unavailable");
    res.json({ success: true, data: value });
  });
  async function passage(id: string) {
    const value = await passages.findOne(
      { _id: id },
      { projection: { _id: 0 } },
    );
    return value &&
      safeEvidence(value.text) &&
      (await documents.findOne(
        { _id: value.editionId, ...approvedSource },
        { projection: { _id: 1 } },
      ))
      ? value
      : null;
  }
  router.get("/passages/:id", async (req, res) => {
    const record = await passage(req.params.id);
    if (!record) return fail(res, 404, "NOT_FOUND", "Passage unavailable");
    res.json({ success: true, data: record });
  });
  const bookmarks = db.collection("bookmarks");
  router.post("/bookmarks", async (req, res) => {
    const id = req.body?.passageId;
    if (typeof id !== "string" || id.length > 128)
      return fail(res, 400, "INVALID_INPUT", "Invalid passage ID");
    if (!(await passage(id)))
      return fail(res, 404, "NOT_FOUND", "Passage unavailable");
    await bookmarks.updateOne(
      { userId: res.locals.user._id, passageId: id },
      { $setOnInsert: { createdAt: new Date() } },
      { upsert: true },
    );
    res.json({ success: true, data: null });
  });
  router.delete("/bookmarks/:id", async (req, res) => {
    await bookmarks.deleteOne({
      userId: res.locals.user._id,
      passageId: req.params.id,
    });
    res.json({ success: true, data: null });
  });
  router.get("/bookmarks", async (_req, res) => {
    const data = await bookmarks
      .aggregate([
        { $match: { userId: res.locals.user._id } },
        { $sort: { createdAt: -1 } },
        {
          $lookup: {
            from: "libraryPassages",
            localField: "passageId",
            foreignField: "_id",
            as: "record",
          },
        },
        { $unwind: "$record" },
        {
          $lookup: {
            from: "sourceDocuments",
            localField: "record.editionId",
            foreignField: "_id",
            as: "source",
          },
        },
        { $match: { source: { $elemMatch: approvedSource } } },
        { $limit: 100 },
        { $replaceWith: "$record" },
        { $unset: "_id" },
      ])
      .toArray();
    res.json({
      success: true,
      data: data.filter(
        (record) =>
          typeof record.text === "string" && safeEvidence(record.text),
      ),
    });
  });
  return router;
}
