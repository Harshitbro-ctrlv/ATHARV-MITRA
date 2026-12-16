import { chatRoutes } from "./chat/routes";
import { adminRoutes } from "./admin/routes";
import { mediaRoutes } from "./media/routes";
import { ObjectId } from "mongodb";
import type { ChatTurn } from "@atharv/contracts";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import { healthResponse } from "@atharv/contracts";

import type { ErrorRequestHandler } from "express";
import { accountRoutes, fail } from "./auth/routes";
import type { Database } from "./auth/database";
export function createApp(
  webOrigin: string,
  accounts?: { db: Database; key: Uint8Array },
) {
  const app = express();
  app.disable("x-powered-by");
  app.use(
    helmet(),
    cors({ origin: webOrigin, credentials: true }),
    express.json({ limit: "16kb" }),
  );
  app.get("/api/v1/health", (_request, response) => {
    response.set("Cache-Control", "no-store").json(
      healthResponse.parse({
        success: true,
        data: { service: "atharv-mitra", status: "ok" },
      }),
    );
  });
  app.get("/api/v1/ready", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    if (!accounts)
      return fail(
        res,
        503,
        "DATABASE_UNAVAILABLE",
        "Reader storage is unavailable",
      );
    try {
      await accounts.db.client.db().command({ ping: 1 }, { timeoutMS: 3000 });
      res.json({ success: true, data: { database: "connected" } });
    } catch {
      return fail(
        res,
        503,
        "DATABASE_UNAVAILABLE",
        "Reader storage is unavailable",
      );
    }
  });
  if (accounts) {
    app.use("/api/v1", accountRoutes(accounts.db, accounts.key, webOrigin));
    app.use(
      "/api/v1",
      chatRoutes(accounts.db),
      mediaRoutes(undefined, async (userId, conversationId, messageId) => {
        if (!(userId instanceof ObjectId)) return;
        const record = await accounts.db.client
          .db()
          .collection<{ _id: ObjectId; userId: ObjectId; turns: ChatTurn[] }>(
            "conversations",
          )
          .findOne(
            {
              _id: new ObjectId(conversationId),
              userId,
              "turns.id": messageId,
            },
            { projection: { "turns.$": 1 }, maxTimeMS: 5000 },
          );
        const turn = record?.turns[0];
        if (turn) return { text: turn.answer, language: turn.language };
      }),
    );
    app.use("/api/v1/admin", adminRoutes(accounts.db));
  } else
    app.use(
      [
        "auth",
        "users",
        "admin",
        "library",
        "chat",
        "conversations",
        "feedback",
        "voice",
        "vision",
        "media",
        "rag",
      ].map((group) => "/api/v1/" + group),
      (_req, res) =>
        fail(
          res,
          503,
          "ACCOUNTS_UNAVAILABLE",
          "Account storage is not configured",
        ),
    );
  const handleError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === "entity.too.large")
      return fail(res, 413, "TOO_LARGE", "Request exceeds the size limit");
    if (error.type === "entity.parse.failed")
      return fail(res, 400, "INVALID_JSON", "Invalid JSON");
    return fail(res, 500, "INTERNAL_ERROR", "Request failed");
  };
  app.use(handleError);
  app.use((_request, response) =>
    response.status(404).json({
      success: false,
      error: { code: "NOT_FOUND", message: "Route not found" },
    }),
  );
  return app;
}
