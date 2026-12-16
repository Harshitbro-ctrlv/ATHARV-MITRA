import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import express, { type Express } from "express";
import { ObjectId } from "mongodb";
import { SignJWT } from "jose";
import { admin, adminDashboardSchema } from "@atharv/contracts";
import { openDatabase, type Database } from "./auth/database";
import { createApp } from "./app";
import { adminRoutes } from "./admin/routes";

async function listen(t: TestContext, app: Express) {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return "http://127.0.0.1:" + address.port + "/api/v1";
}
test("admin router rejects missing and unprivileged principals before reading or parsing documents", async (t) => {
  const app = express();
  app.use((req, res, next) => {
    if (req.get("x-test-role"))
      res.locals.user = { role: req.get("x-test-role") };
    next();
  });
  app.use("/api/v1/admin", adminRoutes({} as Database));
  const base = await listen(t, app);
  for (const [method, path] of [
    ["GET", "/users"],
    ["GET", "/analytics"],
    ["GET", "/feedback"],
    ["GET", "/documents"],
    ["POST", "/documents"],
    ["POST", "/documents/a/review"],
    ["GET", "/documents/a/review"],
    ["POST", "/documents/a/process"],
    ["DELETE", "/documents/a"],
  ]) {
    assert.equal((await fetch(base + "/admin" + path, { method })).status, 401);
    const response = await fetch(base + "/admin" + path, {
      method,
      headers: { "x-test-role": "user" },
    });
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("Cache-Control"), "no-store");
  }
});
function testPdf() {
  const text = "BT /F1 12 Tf 12 40 Td (Administrator synthetic fixture) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 220 100] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "<< /Length " + text.length + " >>\nstream\n" + text + "\nendstream",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = ["0000000000 65535 f "];
  for (const [index, object] of objects.entries()) {
    offsets.push(String(pdf.length).padStart(10, "0") + " 00000 n ");
    pdf += index + 1 + " 0 obj\n" + object + "\nendobj\n";
  }
  return new Blob(
    [
      pdf +
        "xref\n0 6\n" +
        offsets.join("\n") +
        "\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
        pdf.length +
        "\n%%EOF",
    ],
    { type: "application/pdf" },
  );
}

test(
  "Mongo admin sessions, analytics, licensed PDF import, review, lookup and retirement",
  { skip: !process.env.TEST_MONGODB_URI },
  async (t) => {
    const uri = new URL(process.env.TEST_MONGODB_URI!);
    uri.pathname = "/atharv_admin_test_" + randomUUID().replaceAll("-", "");
    const connection = await openDatabase(uri.href);
    const db = connection.client.db();
    t.after(async () => {
      await db.dropDatabase();
      await connection.client.close();
    });
    const key = randomBytes(32);
    const { insertedId: userId } = await connection.users.insertOne({
      email: "admin@example.org",
      passwordHash: "secret fixture",
      name: "Administrator",
      role: "admin",
      preferredLanguage: "en",
      createdAt: new Date(),
    });
    await connection.users.insertOne({
      email: "reader@example.org",
      passwordHash: "secret fixture",
      name: "Reader",
      role: "user",
      preferredLanguage: "hi",
      createdAt: new Date(),
    });
    const { insertedId: sessionId } = await connection.sessions.insertOne({
      userId,
      refreshHash: "fixture",
      expiresAt: new Date(Date.now() + 60000),
    });
    const token = await new SignJWT({ sid: sessionId.toHexString() })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(userId.toHexString())
      .setIssuer("atharv-mitra")
      .setAudience("atharv-clients")
      .setExpirationTime("1m")
      .sign(key);
    const base = await listen(
      t,
      createApp("http://localhost:5173", { db: connection, key }),
    );
    const headers = { authorization: "Bearer " + token };
    const id = new ObjectId().toHexString();
    await db.collection("conversations").insertOne({
      userId,
      turns: [
        {
          id,
          text: "private question",
          answer: "private answer",
          feedback: {
            rating: "up",
            feedbackText: "Helpful excerpt",
            createdAt: new Date(),
          },
        },
      ],
    });
    const information = await admin.dashboard(base, token);
    assert.deepEqual(
      [
        information.users,
        information.conversations,
        information.turns,
        information.helpful,
        information.unhelpful,
      ],
      [2, 1, 1, 1, 0],
    );
    assert.equal(adminDashboardSchema.safeParse(information).success, true);
    assert.equal(information.textIndex, false);
    const feedback = await admin.feedback(base, token);
    assert.equal(feedback.items[0].feedbackText, "Helpful excerpt");
    const rawFeedback = await (
      await fetch(base + "/admin/feedback", { headers })
    ).text();
    assert.ok(
      !rawFeedback.includes("private question") &&
        !rawFeedback.includes("private answer"),
    );
    const first = await (
      await fetch(base + "/admin/users?limit=1", { headers })
    ).json();
    const second = await (
      await fetch(base + "/admin/users?limit=1&after=" + first.data.next, {
        headers,
      })
    ).json();
    assert.notEqual(first.data.items[0]._id, second.data.items[0]._id);
    assert.equal(first.data.items[0].passwordHash, undefined);
    assert.equal(second.data.next, null);
    assert.equal(
      (await fetch(base + "/admin/users?after=bad", { headers })).status,
      400,
    );
    assert.equal(
      (await fetch(base + "/admin/users?limit=10000", { headers })).status,
      400,
    );
    assert.equal(
      (await fetch(base + "/admin/documents", { method: "POST", headers }))
        .status,
      415,
    );
    const approval = {
      id: "fixture",
      title: "Admin fixture",
      language: "en",
      rights: "Self-authored fixture",
      approved: true as const,
    };
    const pdf = testPdf();
    const manifest = join(tmpdir(), `atharv-approval-${randomUUID()}.json`);
    const previousManifest = process.env.CORPUS_MANIFEST_PATH;
    await writeFile(
      manifest,
      JSON.stringify({
        sources: [
          {
            id: approval.id,
            title: approval.title,
            language: approval.language,
            sha256: createHash("sha256")
              .update(Buffer.from(await pdf.arrayBuffer()))
              .digest("hex"),
            status: "approved-for-publication",
            license: "Self-authored fixture",
            licenseEvidence: "Generated by this integration test",
            approvedAt: "2026-12-16",
            permissions: {
              indexing: true,
              thirdParty: true,
              excerpts: true,
              redistribution: false,
            },
          },
        ],
      }),
      { flag: "wx" },
    );
    process.env.CORPUS_MANIFEST_PATH = manifest;
    t.after(async () => {
      if (previousManifest === undefined)
        delete process.env.CORPUS_MANIFEST_PATH;
      else process.env.CORPUS_MANIFEST_PATH = previousManifest;
      await unlink(manifest);
    });
    const media = { "Content-Type": "application/pdf" };
    assert.equal(
      (
        await fetch(base + "/admin/documents", {
          method: "POST",
          headers: { ...headers, ...media },
          body: pdf,
        })
      ).status,
      400,
    );
    await assert.rejects(
      admin.import(base, token, approval, new Blob(["hello"])),
      /PDF bytes/,
    );
    assert.equal(
      (await admin.import(base, token, approval, pdf)).status,
      "ready",
    );
    assert.equal(
      (await admin.import(base, token, approval, pdf)).status,
      "ready",
    );
    assert.equal((await admin.dashboard(base, token)).passages, 1);
    assert.equal((await admin.dashboard(base, token)).textIndex, true);
    assert.equal(
      (await admin.documents(base, token)).items[0].rights,
      approval.rights,
    );
    const sources = db.collection<{
      _id: string;
      status: string;
      reviewPages?: number[];
    }>("sourceDocuments");
    await sources.updateOne(
      { _id: "fixture" },
      { $set: { status: "review", reviewPages: [1, 2] } },
    );
    const review = await admin.review(base, token, "fixture", 0);
    assert.deepEqual(review.chunks, ["Administrator synthetic fixture"]);
    await admin.approvePage(base, token, "fixture", 1);
    assert.equal((await admin.review(base, token, "fixture", 0)).page, 2);
    await assert.rejects(
      admin.approvePage(base, token, "fixture", 2),
      /readable page text/,
    );
    await sources.updateOne({ _id: "fixture" }, { $set: { reviewPages: [1] } });
    await admin.approvePage(base, token, "fixture", 1);
    assert.equal((await admin.documents(base, token)).items[0].status, "ready");
    await admin.remove(base, token, "fixture");
    await admin.remove(base, token, "fixture");
    assert.equal(await db.collection("libraryPassages").countDocuments(), 0);
    assert.equal(
      (await admin.documents(base, token)).items[0].status,
      "retired",
    );
    await assert.rejects(admin.import(base, token, approval, pdf), /retired/);
    await connection.users.updateOne(
      { _id: userId },
      { $set: { role: "user" } },
    );
    assert.equal(
      (await fetch(base + "/admin/dashboard", { headers })).status,
      403,
    );
  },
);
