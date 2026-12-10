import { openDatabase } from "./auth/database";
import { createApp } from "./app";
const port = Number(process.env.PORT ?? 4100);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("PORT must be an integer between 1 and 65535");
const origin = new URL(process.env.WEB_ORIGIN ?? "http://localhost:5173")
  .origin;
const uri = process.env.MONGODB_URI;
const key = new TextEncoder().encode(process.env.JWT_SECRET ?? "");
if (uri && key.length < 32)
  throw new Error("Configure JWT_SECRET with at least 32 random bytes");
const accounts = uri ? { db: await openDatabase(uri), key } : undefined;
const server = createApp(origin, accounts).listen(port, "0.0.0.0", () =>
  console.info(JSON.stringify({ event: "listening", port })),
);
server.requestTimeout = 15000;
process.on("SIGTERM", () =>
  server.close(() => void accounts?.db.client.close()),
);
