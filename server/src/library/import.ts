import { openDatabase } from "../auth/database";
import { importSource } from "./store";
import { publicationApproval } from "./governance";
const [file, id, title, language, rights] = process.argv.slice(2);
if (!file || !id || !title || !language || !rights || !process.env.MONGODB_URI)
  throw new Error(
    "Set MONGODB_URI and supply PDF, immutable edition ID, title, language and reuse basis",
  );
const approval = await publicationApproval(id, { title, language });
if (!approval?.sha256)
  throw new Error("This edition has no matching corpus publication approval");
const db = await openDatabase(process.env.MONGODB_URI);
try {
  console.info(
    JSON.stringify(
      await importSource(
        db.client.db(),
        file,
        { id, title, language },
        rights,
        approval.sha256,
        approval.verifiedBlankPages,
        approval.excludedPages,
      ),
    ),
  );
} finally {
  await db.client.close();
}
