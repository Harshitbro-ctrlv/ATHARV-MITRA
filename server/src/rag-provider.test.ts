import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type RequestListener } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { MongoClient } from "mongodb";
import { chunkPage } from "./rag/passages";
import {
  evidenceHealth,
  deleteEditionVectors,
  indexReadySources,
  searchEvidence,
} from "./rag/evidence";
import { HttpEmbeddings, QdrantIndex, semanticConfig } from "./rag/providers";
import { evaluate, scoreHumanReview } from "./rag/evaluate";
import { configuredOcr } from "./rag/ocr";
import { configuredSelector } from "./chat/provider";

async function listen(handler: RequestListener) {
  const http = createServer(handler);
  http.listen(0, "127.0.0.1");
  await once(http, "listening");
  return {
    url:
      "http://127.0.0.1:" +
      (http.address() as AddressInfo).port +
      "/embeddings",
    close: () =>
      new Promise<void>((resolve) => {
        http.close(() => resolve());
        http.closeAllConnections();
      }),
  };
}

const base = {
  RAG_EMBEDDING_MODEL: "fixture",
  RAG_EMBEDDING_DIMENSIONS: "2",
  RAG_EMBEDDING_API_KEY: "local-fixture",
  QDRANT_URL: "http://127.0.0.1:6333",
  RAG_EMBEDDING_USD_PER_MILLION_TOKENS: "2",
};
test("embedding adapter retries throttling, orders indexed results, validates shape and accounts usage", async (t) => {
  let calls = 0;
  const service = await listen(async (req, res) => {
    calls++;
    assert.equal(req.headers.authorization, "Bearer local-fixture");
    if (calls === 1) {
      res.writeHead(429).end();
      return;
    }
    res.setHeader("Content-Type", "application/json");
    const data = [
      { index: 1, embedding: [0, 1] },
      { index: 0, embedding: [1, 0] },
    ];
    if (calls === 3) data[0].index = 0;
    res.end(JSON.stringify({ data, usage: { total_tokens: 10 } }));
  });
  t.after(service.close);
  const adapter = new HttpEmbeddings(
    semanticConfig({ ...base, RAG_EMBEDDING_URL: service.url }),
  );
  assert.deepEqual(await adapter.embed(["one", "two"]), [
    [1, 0],
    [0, 1],
  ]);
  assert.deepEqual(adapter.usage(), {
    successfulBatches: 1,
    reportedTokens: 10,
    batchesWithoutUsage: 0,
    estimatedUsd: 0.00002,
  });
  await assert.rejects(
    adapter.embed(["one", "two"]),
    /Invalid embedding response/,
  );
  assert.throws(() =>
    semanticConfig({
      ...base,
      RAG_EMBEDDING_URL: service.url,
      RAG_EMBEDDING_DIMENSIONS: "-1",
    }),
  );
  assert.throws(() => configuredOcr("../eng"));
});

test("evaluation includes misses in precision@K and separates abstention, citation and human ratings", async () => {
  const [p] = chunkPage(
    {
      id: "test",
      title: "Transport fixture",
      contentHash: "fixture",
      language: "en",
    },
    1,
    "A cobalt ribbon marks the atlas.",
  );
  const dataset = {
    reviewedBy: "Test fixture",
    editionNotes: "Synthetic only",
    cases: [
      {
        id: "yes",
        language: "en",
        query: "Find the atlas",
        relevantPassageIds: [p.id, "missing"],
      },
      { id: "no", language: "hi", query: "अज्ञात विषय", relevantPassageIds: [] },
    ],
  };
  const result = await evaluate(dataset, async (q) =>
    q.includes("atlas") ? [p] : [],
  );
  assert.equal(result.precisionAtK, 0.2);
  assert.equal(result.recallAtK, 0.5);
  assert.equal(result.abstentionOnUnanswerable, 1);
  assert.equal(result.citationValidity, 1);
  assert.equal(result.citationRelevance, 1);
  const ratings = scoreHumanReview({
    reviewedBy: "fixture",
    rows: [
      { id: "yes", faithfulness: 4, contextRelevance: 3 },
      { id: "no", faithfulness: null, contextRelevance: 5 },
    ],
  });
  assert.deepEqual(ratings.faithfulness, { rated: 1, mean: 4 });
  assert.deepEqual(ratings.contextRelevance, { rated: 2, mean: 4 });
});

test(
  "real Qdrant and Mongo publish only complete editions, reuse vectors, verify canonical results and revoke access",
  {
    skip: !(process.env.TEST_QDRANT_URL && process.env.TEST_MONGODB_URI),
  },
  async (t) => {
    let failLastBatch = true;
    const service = await listen(async (req, res) => {
      let raw = "";
      for await (const part of req) raw += part;
      const body = JSON.parse(raw);
      assert.equal(body.dimensions, 2);
      if (failLastBatch && body.input.length === 1) {
        res.writeHead(400).end();
        return;
      }
      res.end(
        JSON.stringify({
          data: body.input.map((text: string, index: number) => ({
            index,
            embedding: /atlas|नीला/u.test(text) ? [1, 0] : [0, 1],
          })),
          usage: { total_tokens: body.input.length * 2 },
        }),
      );
    });
    t.after(service.close);
    const suffix = randomUUID().replaceAll("-", "");
    const settings = {
      ...base,
      RAG_EMBEDDING_URL: service.url,
      QDRANT_URL: process.env.TEST_QDRANT_URL!,
      QDRANT_COLLECTION: "test_" + suffix,
      RAG_SCORE_THRESHOLD: "0.8",
    };
    const saved = new Map(
      Object.keys(settings).map((k) => [k, process.env[k]]),
    );
    Object.assign(process.env, settings);
    t.after(() => {
      for (const [key, value] of saved) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    });
    const client = new MongoClient(process.env.TEST_MONGODB_URI!);
    const db = client.db("rag_test_" + suffix);
    t.after(async () => {
      try {
        await db.dropDatabase();
      } finally {
        await client.close();
      }
    });
    const endpoint =
      settings.QDRANT_URL + "/collections/" + settings.QDRANT_COLLECTION;
    t.after(async () => {
      const response = await fetch(endpoint, {
        method: "DELETE",
        headers: process.env.QDRANT_API_KEY
          ? { "api-key": process.env.QDRANT_API_KEY }
          : {},
      });
      assert.ok(response.ok || response.status === 404);
    });
    const edition = {
      id: "approved",
      title: "Transport fixture",
      contentHash: "hash-v1",
      language: "en",
    };
    const sources = db.collection<{
      _id: string;
      status: string;
      rights: string;
      contentHash: string;
    }>("sourceDocuments");
    const passages = db.collection<{
      _id: string;
      id: string;
      editionId: string;
      text: string;
      title: string;
      page: number;
      language: string;
    }>("libraryPassages");
    await sources.insertMany([
      {
        _id: edition.id,
        status: "ready",
        rights: "Self-authored test",
        contentHash: edition.contentHash,
      },
      {
        _id: "pending",
        status: "review",
        rights: "Self-authored test",
        contentHash: "pending-hash",
      },
    ]);
    const corpus = Array.from(
      { length: 33 },
      (_, i) =>
        chunkPage(
          edition,
          i + 1,
          i === 0 ? "A cobalt ribbon marks the atlas." : "Shelf " + i,
        )[0],
    );
    const pending = chunkPage(
      { ...edition, id: "pending" },
      1,
      "A pending atlas entry",
    )[0];
    await passages.insertMany(
      [...corpus, pending].map((p) => ({ ...p, _id: p.id })),
    );
    await assert.rejects(indexReadySources(db), /HTTP 400/);
    assert.deepEqual(await searchEvidence(db, "नीला"), []);
    failLastBatch = false;
    const resumed = await indexReadySources(db);
    assert.equal(resumed.indexed, 1);
    assert.equal(resumed.reused, 32);
    assert.equal(resumed.editions, 1);
    assert.equal((await indexReadySources(db)).reportedTokens, 0);
    assert.deepEqual(await searchEvidence(db, "नीला"), [corpus[0]]);
    const ai = configuredSelector({
      OPENAI_API_KEY: "fixture-only",
      CHAT_MODEL: "fixture-model",
    });
    const originalFetch = globalThis.fetch;
    const requests: string[] = [];
    const question = "मानचित्र संग्रह की पहचान क्या है?";
    const explanation = "नीले फीते से उस मानचित्र संग्रह की पहचान होती है।";
    const modelResponses = t.mock.method(
      globalThis,
      "fetch",
      async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
        if (String(input) !== "https://api.openai.com/v1/chat/completions")
          return originalFetch(input, init);
        const request = JSON.parse(String(init?.body));
        const payload = JSON.parse(request.messages[1].content);
        assert.equal(payload.query, question);
        assert.equal(payload.language, "hi");
        let result: unknown;
        if ("explanation" in payload) {
          requests.push("verify");
          assert.equal(payload.quote, corpus[0].text);
          result = { supported: true };
        } else if ("passages" in payload) {
          requests.push("answer");
          assert.ok(
            payload.passages.some(
              ({ id }: { id: string }) => id === corpus[0].id,
            ),
          );
          result = {
            kind: "quote",
            id: corpus[0].id,
            quote: corpus[0].text,
            explanation,
          };
        } else {
          requests.push("plan");
          result = { query: "atlas" };
        }
        return Response.json({
          choices: [{ message: { content: JSON.stringify(result) } }],
        });
      },
    );
    try {
      const report = await evaluate(
        {
          reviewedBy: "Integration test",
          editionNotes: "Original synthetic fixture",
          cases: [
            {
              id: "hi-atlas",
              query: question,
              language: "hi",
              relevantPassageIds: [corpus[0].id],
            },
          ],
        },
        (query) => searchEvidence(db, query),
        ai,
      );
      assert.deepEqual(requests, ["plan", "answer", "verify"]);
      assert.equal(report.citationValidity, 1);
      assert.equal(report.recallAtK, 1);
      assert.deepEqual(report.rows[0].answer.sources, [corpus[0]]);
      assert.ok(report.rows[0].answer.answer.includes(explanation));
    } finally {
      modelResponses.mock.restore();
    }
    const health = await evidenceHealth(db);
    assert.equal(health.mode, "semantic");
    assert.deepEqual(health.collection, { status: "green", points: 33 });
    await passages.updateOne(
      { _id: corpus[0].id },
      { $set: { text: "Changed without re-indexing" } },
    );
    assert.deepEqual(await searchEvidence(db, "नीला"), []);
    await sources.updateOne(
      { _id: edition.id },
      { $set: { contentHash: "replaced" } },
    );
    assert.deepEqual(await searchEvidence(db, "shelf"), []);
    await sources.updateOne(
      { _id: edition.id },
      { $set: { status: "retired", contentHash: edition.contentHash } },
    );
    assert.deepEqual(await searchEvidence(db, "shelf"), []);
    await deleteEditionVectors(edition.id);
    assert.equal(
      (await new QdrantIndex(semanticConfig(), []).info())?.points,
      0,
    );
  },
);
