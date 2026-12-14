import { openDatabase } from "../auth/database";
import { importSource } from "./store";
const [file, id, title, language, rights] = process.argv.slice(2);
if (!file || !id || !title || !language || !rights || !process.env.MONGODB_URI)
  throw new Error(
    "Set MONGODB_URI and supply PDF, immutable edition ID, title, language and reuse basis",
  );
const db = await openDatabase(process.env.MONGODB_URI);
try {
  console.info(
    JSON.stringify(
      await importSource(
        db.client.db(),
        file,
        { id, title, language },
        rights,
        {
          maxBytes: 128 * 1024 * 1024,
        },
      ),
    ),
  );
} finally {
  await db.client.close();
}
