import { readFile } from "node:fs/promises";
import { MongoClient } from "mongodb";
import { configuredSelector } from "../chat/provider";
import { evidenceHealth, indexReadySources, searchEvidence } from "./evidence";
import { evaluate, scoreHumanReview } from "./evaluate";

const [operation, arg, pageArg] = process.argv.slice(2);
async function run() {
  if (operation === "score" && arg)
    return scoreHumanReview(JSON.parse(await readFile(arg, "utf8")));
  if (
    !["health", "index", "evaluate", "review-blank"].includes(operation) ||
    (operation === "evaluate" && !arg)
  )
    throw new Error(
      "Usage: manage.ts health | index [editionId] | review-blank editionId pdfPage | evaluate dataset.json | score reviewed-output.json",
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
    if (operation === "review-blank") {
      const page = Number(pageArg);
      if (!arg || !Number.isInteger(page) || page < 1 || page > 5000)
        throw new Error("Specify an edition ID and a valid PDF page number");
      if (
        await db.collection("libraryPassages").findOne({ editionId: arg, page })
      )
        throw new Error("Page contains passages. Review its text instead.");
      const result = await db
        .collection<{ _id: string }>("sourceDocuments")
        .updateOne(
          {
            _id: arg,
            status: "review",
            reviewPages: page,
            pages: { $gte: page },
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
                verifiedBlankPages: {
                  $setUnion: [{ $ifNull: ["$verifiedBlankPages", []] }, [page]],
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
        throw new Error("That page is not pending review");
      return { editionId: arg, verifiedBlankPage: page };
    }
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
