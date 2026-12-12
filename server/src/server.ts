import { startRuntime } from "./runtime";
const port = Number(process.env.PORT ?? 4100);
if (!Number.isInteger(port) || port < 1 || port > 65535)
  throw new Error("PORT must be between 1 and 65535");
const { app, db } = await startRuntime();
const server = app.listen(port, "0.0.0.0", () =>
  console.info(JSON.stringify({ event: "listening", port })),
);
server.requestTimeout = 45000;
process.on("SIGTERM", () => server.close(() => void db?.client.close()));
