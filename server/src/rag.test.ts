import test from "node:test";
import assert from "node:assert/strict";
import {
  chunkPage,
  indexPassages,
  retrieve,
  resolveCitations,
  type VectorIndex,
} from "./rag/passages";
import { randomUUID } from "node:crypto";
import { openDatabase } from "./auth/database";
import { importSource, searchLibrary } from "./library/store";
import { extractPdf } from "./rag/pdf";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const edition = {
  id: "fixture",
  title: "Synthetic testing edition",
  language: "en",
  contentHash: "fixture-hash",
};

test("page boundaries, deterministic chunk IDs, overlap and exact citation verification", () => {
  const chunks = chunkPage(edition, 7, "abcdefghijkl", 6, 2);
  assert.deepEqual(
    chunks.map((c) => c.text),
    ["abcdef", "efghij", "ijkl"],
  );
  assert.deepEqual(chunkPage(edition, 7, "abcdefghijkl", 6, 2), chunks);
  assert.equal(
    resolveCitations(chunks, [{ id: chunks[0].id, quote: "abc" }])[0].page,
    7,
  );
  assert.throws(() =>
    resolveCitations(chunks, [{ id: chunks[0].id, quote: "xyz" }]),
  );
  assert.throws(() =>
    resolveCitations(chunks, [{ id: "invented", quote: "abc" }]),
  );
});
test("retrieval with test adapters filters unapproved, duplicate and weak hits", async () => {
  const [passage] = chunkPage(edition, 1, "Fixture text");
  const embed = { embed: async (texts: string[]) => texts.map(() => [1, 0]) };
  const index: VectorIndex = {
    upsert: async (records) => {
      assert.equal(records[0].passage.id, passage.id);
    },
    search: async () => [
      { passage: { ...passage, editionId: "unapproved" }, score: 1 },
      { passage, score: 0.8 },
      { passage, score: 0.8 },
    ],
  };
  await indexPassages([passage], embed, index);
  assert.deepEqual(await retrieve("fixture", ["fixture"], embed, index, 0.7), [
    passage,
  ]);
  assert.deepEqual(
    await retrieve("fixture", ["fixture"], embed, index, 0.9),
    [],
  );
  assert.deepEqual(await retrieve("fixture", [], embed, index, 0), []);
});
test("Poppler extracts the fixture page and preserves its citation", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "atharv-pdf-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const stream = "BT /F1 12 Tf 20 80 Td (Synthetic page one) Tj ET";
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [i, obj] of objs.entries()) {
    offsets.push(pdf.length);
    pdf += i + 1 + " 0 obj\n" + obj + "\nendobj\n";
  }
  const xref = pdf.length;
  pdf +=
    "xref\n0 6\n0000000000 65535 f \n" +
    offsets
      .slice(1)
      .map((n) => String(n).padStart(10, "0") + " 00000 n \n")
      .join("") +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
    xref +
    "\n%%EOF";
  const file = join(dir, "fixture.pdf");
  await writeFile(file, pdf);
  const pages = [];
  for await (const page of extractPdf(file, edition)) pages.push(page);
  assert.equal(pages.length, 1);
  assert.equal(pages[0].page, 1);
  assert.equal(pages[0].passages[0].text, "Synthetic page one");
  const resumed = [];
  for await (const page of extractPdf(
    file,
    edition,
    undefined,
    pages[0].edition.contentHash,
    async (_, total) => total + 1,
  ))
    resumed.push(page);
  assert.deepEqual(resumed, []);
  await t.test(
    "Mongo library retries imports and hides unfinished editions",
    { skip: !process.env.TEST_MONGODB_URI },
    async () => {
      const uri = new URL(process.env.TEST_MONGODB_URI!);
      uri.pathname = "/atharv_library_test_" + randomUUID().replaceAll("-", "");
      const connection = await openDatabase(uri.href);
      const db = connection.client.db();
      try {
        const source = { id: "fixture", title: "Fixture", language: "en" };
        await importSource(db, file, source, "Self-authored");
        assert.equal((await searchLibrary(db, "Synthetic"))[0].page, 1);
        const sources = db.collection<{ _id: string; status: string }>(
          "sourceDocuments",
        );
        for (const status of ["review", "processing"]) {
          await sources.updateOne({ _id: "fixture" }, { $set: { status } });
          assert.deepEqual(await searchLibrary(db, "Synthetic"), []);
        }
        await importSource(db, file, source, "Self-authored");
        await importSource(db, file, source, "Self-authored");
        assert.equal(
          await db.collection("libraryPassages").countDocuments(),
          1,
        );
        assert.equal((await searchLibrary(db, "Synthetic")).length, 1);
        await assert.rejects(
          importSource(
            db,
            file,
            { ...source, title: "Conflicting title" },
            "Self-authored",
          ),
        );
      } finally {
        await db.dropDatabase();
        await connection.client.close();
      }
    },
  );
});
