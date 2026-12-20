import { readFile } from "node:fs/promises";
import {
  MongoClient,
  MongoNetworkError,
  MongoServerSelectionError,
} from "mongodb";
import { setTimeout as delay } from "node:timers/promises";
import { configuredSelector } from "../chat/provider";
import { evidenceHealth, indexReadySources, searchEvidence } from "./evidence";
import { evaluate, scoreHumanReview } from "./evaluate";

const [operation, arg] = process.argv.slice(2);
async function run() {
  if (operation === "score" && arg)
    return scoreHumanReview(JSON.parse(await readFile(arg, "utf8")));
  if (
    !["health", "index", "evaluate"].includes(operation) ||
    (operation === "evaluate" && !arg)
  )
    throw new Error(
      "Usage: manage.ts health | index [editionId] | evaluate dataset.json | score reviewed-output.json",
    );
  if (!process.env.MONGODB_URI) throw new Error("Set MONGODB_URI");
  const client = new MongoClient(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: operation === "index" ? 30000 : 5000,
  });
  try {
    await client.connect();
    const db = client.db();
    if (operation === "health") return await evidenceHealth(db);
    if (operation === "index") {
      const interval = Number(
        process.env.RAG_INDEX_BATCH_INTERVAL_MS?.trim() ||
          (process.env.AI_PROVIDER === "gemini" ? 22000 : 0),
      );
      if (!Number.isSafeInteger(interval) || interval < 0 || interval > 300000)
        throw new Error(
          "RAG_INDEX_BATCH_INTERVAL_MS must be between 0 and 300000",
        );
      return await indexReadySources(db, arg, {
        batchIntervalMs: interval,
        onProgress: (progress) =>
          console.info(
            JSON.stringify({ event: "index-progress", ...progress }),
          ),
      });
    }
    return await evaluate(
      JSON.parse(await readFile(arg, "utf8")),
      (query, phrase) => searchEvidence(db, query, undefined, phrase),
      configuredSelector(),
    );
  } finally {
    await client.close();
  }
}
for (let attempt = 0; ; attempt++) {
  try {
    console.info(JSON.stringify(await run(), null, 2));
    break;
  } catch (error) {
    const unavailable =
      error instanceof MongoNetworkError ||
      error instanceof MongoServerSelectionError;
    if (operation !== "index" || !unavailable || attempt >= 2) {
      console.error(
        unavailable
          ? "MongoDB connection unavailable; saved vector batches can be resumed."
          : error instanceof Error
            ? error.message
            : "RAG operation failed",
      );
      process.exitCode = 1;
      break;
    }
    console.info(
      JSON.stringify({ event: "index-reconnect", attempt: attempt + 1 }),
    );
    await delay(30000);
  }
}
