import { readFile } from "node:fs/promises";
import { MongoClient } from "mongodb";
import { configuredSelector } from "../chat/provider";
import { evaluate, evaluationSet } from "./evaluate";
import { searchEvidence } from "./evidence";
import { semanticConfigured } from "./providers";

const [file] = process.argv.slice(2);
const uri = process.env.MONGODB_URI;
if (!uri || !file)
  throw new Error(
    "Set MONGODB_URI and supply a reviewed evaluation JSON file.",
  );

const dataset = evaluationSet.parse(JSON.parse(await readFile(file, "utf8")));
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
try {
  await client.connect();
  const db = client.db();
  const selector = configuredSelector();
  const { rows, ...metrics } = await evaluate(
    dataset,
    (query) => searchEvidence(db, query),
    selector,
  );
  console.info(
    JSON.stringify(
      {
        ...metrics,
        retrieval: semanticConfigured() ? "semantic" : "keyword",
        modelAssisted: Boolean(selector),
        casesById: rows.map((row) => ({
          id: row.id,
          kind: row.answer.kind,
          retrievedIds: row.hits.map((hit) => hit.id),
          citations: row.answer.sources.map(({ id, editionId, page }) => ({
            id,
            editionId,
            page,
          })),
          elapsedMs: row.elapsedMs,
        })),
      },
      null,
      2,
    ),
  );
} finally {
  await client.close();
}
