import { readFile } from "node:fs/promises";
import { MongoClient } from "mongodb";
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
    serverSelectionTimeoutMS: 5000,
  });
  try {
    await client.connect();
    const db = client.db();
    if (operation === "health") return await evidenceHealth(db);
    if (operation === "index") return await indexReadySources(db, arg);
    return await evaluate(
      JSON.parse(await readFile(arg, "utf8")),
      (query) => searchEvidence(db, query),
      configuredSelector(),
    );
  } finally {
    await client.close();
  }
}
console.info(JSON.stringify(await run(), null, 2));
