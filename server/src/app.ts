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
  if (accounts)
    app.use("/api/v1", accountRoutes(accounts.db, accounts.key, webOrigin));
  else
    app.use(
      ["/api/v1/auth", "/api/v1/users", "/api/v1/admin", "/api/v1/library"],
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
