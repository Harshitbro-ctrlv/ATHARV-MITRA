import { randomBytes } from "node:crypto";
import { Router, type Response } from "express";
import { rateLimit } from "express-rate-limit";
import { ObjectId } from "mongodb";
import { z } from "zod";
import {
  chatEditRequestSchema,
  chatRequestSchema,
  feedbackSchema,
  renameConversationSchema,
  type ChatTurn,
} from "@atharv/contracts";
import type { Database } from "../auth/database";
import { fail } from "../auth/routes";
import { searchEvidence } from "../rag/evidence";
import { answerQuestion } from "./answer";
import { configuredSelector } from "./provider";
import { searchWebEvidence } from "./web-research";

interface StoredTurn extends Omit<ChatTurn, "rating"> {
  createdAt: Date;
  feedback?: { rating: "up" | "down"; feedbackText?: string; createdAt: Date };
}
interface Conversation {
  _id: ObjectId;
  userId: ObjectId;
  title: string;
  turns: StoredTurn[];
  share?: { token: string; expiresAt: Date; title: string; turns: ChatTurn[] };
  updatedAt: Date;
  createdAt: Date;
}
const maxTurns = 100;
const missing = (res: Response) =>
  fail(res, 404, "NOT_FOUND", "Conversation or message not found");
const pageSchema = z.strictObject({
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export function chatRoutes(db: Database) {
  const routes = Router();
  const database = db.client.db();
  const conversations = database.collection<Conversation>("conversations");
  const selector = configuredSelector();
  routes.use(["/chat", "/conversations", "/feedback"], (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (!res.locals.user?._id)
      return fail(res, 401, "INVALID_SESSION", "Sign in again");
    next();
  });
  const limitAnswers = rateLimit({
    windowMs: 60000,
    limit: 30,
    keyGenerator: (_req, res) => String(res.locals.user._id),
    standardHeaders: "draft-7",
    legacyHeaders: false,
    handler: (_req, res) =>
      fail(res, 429, "THROTTLED", "Please try again in a minute"),
  });
  routes.post("/chat", limitAnswers, async (req, res) => {
    const input = chatRequestSchema.safeParse(req.body);
    if (!input.success)
      return fail(
        res,
        400,
        "INVALID_INPUT",
        "Enter a question of up to 2000 characters and a supported language",
      );
    const { text, conversationId } = input.data;
    const language =
      input.data.language ?? res.locals.user.preferredLanguage ?? "en";
    const userId: ObjectId = res.locals.user._id;
    const id = new ObjectId(conversationId);
    const owner = { _id: id, userId };
    let previous: string | undefined;
    let history: import("./provider").HistoryTurn[] = [];
    if (conversationId) {
      const current = await conversations.findOne(owner, {
        projection: { turns: { $slice: -6 } },
      });
      if (!current) return missing(res);
      previous = current.turns.at(-1)?.text;
      history = current.turns.flatMap((turn) => [
        { role: "user" as const, content: turn.text },
        { role: "assistant" as const, content: turn.answer },
      ]);
    }
    const result = await answerQuestion(
      text,
      language,
      (query, phrase) => searchEvidence(database, query, language, phrase),
      selector,
      previous,
      searchWebEvidence,
      history,
    );
    const now = new Date();
    const turn: StoredTurn = {
      id: new ObjectId().toHexString(),
      text,
      language,
      createdAt: now,
      ...result,
    };
    if (conversationId) {
      // Recheck ownership, existence and capacity at commit, including concurrent writes/deletes.
      const stored = await conversations.updateOne(
        { ...owner, [`turns.${maxTurns - 1}`]: { $exists: false } },
        { $push: { turns: turn }, $set: { updatedAt: now } },
      );
      if (!stored.matchedCount) {
        if (!(await conversations.findOne(owner, { projection: { _id: 1 } })))
          return missing(res);
        return fail(
          res,
          409,
          "CONVERSATION_FULL",
          "Start a new conversation to continue",
        );
      }
    } else {
      await conversations.insertOne({
        ...owner,
        title: Array.from(text).slice(0, 80).join(""),
        turns: [turn],
        createdAt: now,
        updatedAt: now,
      });
    }
    res.json({
      success: true,
      data: {
        conversationId: id.toHexString(),
        messageId: turn.id,
        ...result,
      },
    });
  });
  const validShare = /^[A-Za-z0-9_-]{43}$/;
  async function readShared(token: unknown) {
    if (typeof token !== "string" || !validShare.test(token)) return undefined;
    const item = await conversations.findOne(
      { "share.token": token, "share.expiresAt": { $gt: new Date() } },
      { projection: { share: 1 } },
    );
    return item?.share;
  }
  routes.get("/shared-chats/:token", async (req, res) => {
    res.set({
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
    });
    const share = await readShared(req.params.token);
    if (!share) return missing(res);
    return res.json({
      success: true,
      data: { title: share.title, turns: share.turns },
    });
  });
  routes.post(
    "/conversations/import/:token",
    limitAnswers,
    async (req, res) => {
      const share = await readShared(req.params.token);
      if (!share) return missing(res);
      const now = new Date();
      const item: Conversation = {
        _id: new ObjectId(),
        userId: res.locals.user._id,
        title: share.title,
        turns: share.turns.map((turn) => ({
          ...turn,
          id: new ObjectId().toHexString(),
          createdAt: now,
        })),
        createdAt: now,
        updatedAt: now,
      };
      await conversations.insertOne(item);
      return res.status(201).json({
        success: true,
        data: { id: item._id.toHexString(), title: item.title },
      });
    },
  );
  routes.get("/conversations", async (req, res) => {
    const page = pageSchema.safeParse(req.query);
    if (!page.success)
      return fail(res, 400, "INVALID_INPUT", "Invalid conversation page");
    const items = await conversations
      .find({ userId: res.locals.user._id }, { projection: { title: 1 } })
      .sort({ updatedAt: -1, _id: -1 })
      .skip(page.data.offset)
      .limit(page.data.limit)
      .toArray();
    res.json({
      success: true,
      data: items.map((item) => ({
        id: item._id.toHexString(),
        title: item.title,
      })),
    });
  });
  routes.param("id", (_req, res, next, id: string) => {
    if (!ObjectId.isValid(id)) return missing(res);
    res.locals.conversation = {
      _id: new ObjectId(id),
      userId: res.locals.user._id,
    };
    next();
  });
  routes.get("/conversations/:id", async (_req, res) => {
    const item = await conversations.findOne(res.locals.conversation);
    if (!item) return missing(res);
    res.json({
      success: true,
      data: {
        id: item._id.toHexString(),
        title: item.title,
        turns: item.turns.map(
          ({ id, text, answer, sources, kind, language, feedback }) => ({
            id,
            text,
            answer,
            sources,
            kind,
            language,
            rating: feedback?.rating,
          }),
        ),
      },
    });
  });
  routes.patch("/conversations/:id", async (req, res) => {
    const input = renameConversationSchema.safeParse(req.body);
    if (!input.success)
      return fail(
        res,
        400,
        "INVALID_INPUT",
        "Enter a title of up to 100 characters",
      );
    const item = await conversations.findOneAndUpdate(
      res.locals.conversation,
      { $set: { title: input.data.title, updatedAt: new Date() } },
      { projection: { title: 1 }, returnDocument: "after" },
    );
    if (!item) return missing(res);
    res.json({
      success: true,
      data: { id: item._id.toHexString(), title: item.title },
    });
  });
  routes.patch(
    "/conversations/:id/turns/:messageId",
    limitAnswers,
    async (req, res) => {
      const input = chatEditRequestSchema.safeParse(req.body);
      if (!input.success)
        return fail(
          res,
          400,
          "INVALID_INPUT",
          "Enter a question of up to 2000 characters",
        );
      const owner = res.locals.conversation;
      const item = await conversations.findOne(owner);
      if (!item) return missing(res);
      const index = item.turns.findIndex(
        (turn) => turn.id === req.params.messageId,
      );
      const original = item.turns[index];
      if (!original) return missing(res);
      const { text } = input.data;
      const result = await answerQuestion(
        text,
        original.language,
        (query, phrase) =>
          searchEvidence(database, query, original.language, phrase),
        selector,
        item.turns[index - 1]?.text,
        (query, phrase, topic) =>
          searchWebEvidence(query, phrase, topic, input.data.refreshResearch),
        item.turns.slice(Math.max(0, index - 6), index).flatMap((turn) => [
          { role: "user" as const, content: turn.text },
          { role: "assistant" as const, content: turn.answer },
        ]),
      );
      const now = new Date();
      const turn: StoredTurn = {
        ...result,
        text,
        language: original.language,
        id: new ObjectId().toHexString(),
        createdAt: now,
      };
      const saved = await conversations.updateOne(
        {
          ...owner,
          [`turns.${index}.id`]: original.id,
          ...(index > 0
            ? { [`turns.${index - 1}.id`]: item.turns[index - 1].id }
            : {}),
        },
        { $set: { [`turns.${index}`]: turn, updatedAt: now } },
      );
      if (!saved.matchedCount)
        return fail(
          res,
          409,
          "CONVERSATION_CHANGED",
          "This conversation changed. Reopen it and try again.",
        );
      res.json({
        success: true,
        data: {
          conversationId: item._id.toHexString(),
          messageId: turn.id,
          ...result,
        },
      });
    },
  );
  routes.post(
    "/conversations/:id/turns/:messageId/branch",
    limitAnswers,
    async (req, res) => {
      const owner = res.locals.conversation;
      const source = await conversations.findOne(owner);
      const index =
        source?.turns.findIndex((turn) => turn.id === req.params.messageId) ??
        -1;
      if (!source || index < 0) return missing(res);
      const now = new Date();
      const branch = {
        _id: new ObjectId(),
        userId: source.userId,
        title: ("Branch: " + source.title).slice(0, 100),
        turns: source.turns.slice(0, index + 1).map((turn) => {
          const copy = { ...turn, id: new ObjectId().toHexString() };
          delete copy.feedback;
          return copy;
        }),
        createdAt: now,
        updatedAt: now,
      };
      await conversations.insertOne(branch);
      res.status(201).json({
        success: true,
        data: { id: branch._id.toHexString(), title: branch.title },
      });
    },
  );
  routes.get("/conversations/:id/share", async (_req, res) => {
    const item = await conversations.findOne(res.locals.conversation, {
      projection: { share: 1 },
    });
    if (!item) return missing(res);
    const share = item.share;
    return res.json({
      success: true,
      data:
        share && share.expiresAt > new Date()
          ? { token: share.token, expiresAt: share.expiresAt.toISOString() }
          : null,
    });
  });
  routes.post("/conversations/:id/share", limitAnswers, async (_req, res) => {
    const owner = res.locals.conversation;
    const item = await conversations.findOne(owner);
    if (!item) return missing(res);
    if (item.share && item.share.expiresAt > new Date())
      return res.json({
        success: true,
        data: {
          token: item.share.token,
          expiresAt: item.share.expiresAt.toISOString(),
        },
      });
    const turns = item.turns.map(
      ({ id, text, answer, sources, language, kind }) => ({
        id,
        text,
        answer,
        sources,
        language,
        kind,
      }),
    );
    if (Buffer.byteLength(JSON.stringify(turns)) > 1_000_000)
      return fail(
        res,
        413,
        "SHARE_TOO_LARGE",
        "This conversation is too large to share as a link.",
      );
    const share = {
      token: randomBytes(32).toString("base64url"),
      expiresAt: new Date(Date.now() + 30 * 86400_000),
      title: item.title,
      turns,
    };
    const saved = await conversations.updateOne(
      {
        ...owner,
        updatedAt: item.updatedAt,
        "share.token": item.share?.token ?? { $exists: false },
      },
      { $set: { share } },
    );
    if (!saved.matchedCount)
      return fail(
        res,
        409,
        "CONVERSATION_CHANGED",
        "The conversation changed. Try again.",
      );
    return res.status(201).json({
      success: true,
      data: { token: share.token, expiresAt: share.expiresAt.toISOString() },
    });
  });
  routes.delete("/conversations/:id/share", async (_req, res) => {
    const saved = await conversations.updateOne(res.locals.conversation, {
      $unset: { share: "" },
    });
    if (!saved.matchedCount) return missing(res);
    return res.json({ success: true, data: null });
  });
  routes.delete("/conversations/:id", async (_req, res) => {
    const result = await conversations.deleteOne(res.locals.conversation);
    if (!result.deletedCount) return missing(res);
    res.json({ success: true, data: null });
  });
  routes.post("/feedback", async (req, res) => {
    const input = feedbackSchema.safeParse(req.body);
    if (!input.success)
      return fail(
        res,
        400,
        "INVALID_INPUT",
        "Enter a message and a valid rating",
      );
    const { conversationId, messageId, rating, feedbackText } = input.data;
    const result = await conversations.updateOne(
      {
        _id: new ObjectId(conversationId),
        userId: res.locals.user._id,
        "turns.id": messageId,
      },
      {
        $set: {
          "turns.$.feedback": { rating, feedbackText, createdAt: new Date() },
        },
      },
    );
    if (!result.matchedCount) return missing(res);
    res.json({ success: true, data: null });
  });
  return routes;
}
