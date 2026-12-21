import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type RequestListener } from "node:http";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { MongoClient, type Db } from "mongodb";
import { MongoVectorIndex } from "./rag/mongo-vector";
import { answerQuestion } from "./chat/answer";
import { chunkPage } from "./rag/passages";
import {
  evidenceHealth,
  deleteEditionVectors,
  indexReadySources,
  searchEvidence,
} from "./rag/evidence";
import {
  HttpEmbeddings,
  ProviderRateLimitError,
  QdrantIndex,
  semanticConfig,
  semanticConfigured,
} from "./rag/providers";
import { evaluate, scoreHumanReview } from "./rag/evaluate";
import { configuredOcr } from "./rag/ocr";
import { sourceScope } from "./library/governance";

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
test("lexical search mode keeps stale vector credentials inactive", () => {
  const env = {
    ...base,
    AI_PROVIDER: "gemini",
    GEMINI_EMBED_MODEL: "gemini-embedding-001",
    RAG_SEARCH_MODE: "lexical",
  };
  assert.equal(semanticConfigured(env), false);
  assert.throws(() => semanticConfig(env), /disabled in lexical search mode/);
  assert.equal(semanticConfigured({ RAG_SEARCH_MODE: "semantic" }), true);
  assert.equal(semanticConfigured(base), true);
  assert.equal(semanticConfigured({}), false);
  assert.equal(
    semanticConfigured({
      AI_PROVIDER: "gemini",
      GEMINI_EMBED_MODEL: "gemini-embedding-001",
      RAG_EMBEDDING_DIMENSIONS: "768",
    }),
    false,
  );
});

test("named library editions retain relevant evidence when Gemini is unavailable", async () => {
  const query =
    "What are the eight limbs of yoga according to the NCERT secondary stage yoga book?";
  assert.deepEqual(sourceScope(query).editions, ["ncert-yoga-secondary-2015"]);
  assert.doesNotMatch(sourceScope(query).topic, /NCERT/iu);
  assert.match(
    sourceScope("What is the purpose of NLEAM?").topic,
    /procurement/,
  );
  const [passage] = chunkPage(
    {
      id: "ncert-yoga-secondary-2015",
      title: "Yoga fixture",
      language: "en",
      contentHash: "fixture",
    },
    25,
    "The eight limbs of yoga include yama and niyama.",
  );
  const answer = await answerQuestion(
    query,
    "en",
    async () => [passage],
    {
      select: async () => {
        throw new Error("Provider unavailable");
      },
    },
    undefined,
    async () => {
      throw new Error("Unexpected online search");
    },
  );
  assert.equal(answer.kind, "extractive");
  assert.deepEqual(answer.sources, [passage]);
  assert.match(answer.answer, /PDF p\. 25/);
});

test("chat planning searches the topic instead of page footers and ranks shared evidence first", async (t) => {
  const previousMode = process.env.RAG_SEARCH_MODE;
  const previousProvider = process.env.AI_PROVIDER;
  process.env.RAG_SEARCH_MODE = "lexical";
  process.env.AI_PROVIDER = "openai";
  t.after(() => {
    if (previousMode === undefined) delete process.env.RAG_SEARCH_MODE;
    else process.env.RAG_SEARCH_MODE = previousMode;
    if (previousProvider === undefined) delete process.env.AI_PROVIDER;
    else process.env.AI_PROVIDER = previousProvider;
  });
  const edition = {
    id: "fixture",
    title: "Atharva-Veda",
    language: "en",
    contentHash: "fixture",
  };
  const [weak] = chunkPage(edition, 1, "The earth is wide. Atharva-Veda.");
  const [relevant] = chunkPage(
    edition,
    2,
    "Mother earth shelters her offspring.",
  );
  const searched: string[] = [];
  const db = {
    collection: (name: string) =>
      name === "sourceDocuments"
        ? { findOne: async () => ({ _id: edition.id }) }
        : {
            aggregate: (
              pipeline: { $match: { $text: { $search: string } } }[],
            ) => ({
              toArray: async () => {
                const query = pipeline[0].$match.$text.$search;
                searched.push(query);
                return query.includes("offspring")
                  ? [relevant]
                  : [weak, relevant];
              },
            }),
          },
  } as unknown as Db;
  const question = "What does the Atharva-Veda say about the earth as mother?";
  const answer = await answerQuestion(
    question,
    "en",
    (q, phrase) => searchEvidence(db, q, "en", phrase),
    {
      planRetrieval: async () => "mother earth offspring",
      select: async (original, _language, candidates) => {
        assert.equal(original, question);
        assert.equal(candidates[0].id, relevant.id);
        return { kind: "quote", id: relevant.id, quote: relevant.text };
      },
    },
  );
  assert.deepEqual(searched.sort(), ["earth mother", "earth mother offspring"]);
  assert.deepEqual(answer.sources, [relevant]);
});

test("MongoDB vectors use the Atlas index, revision filter and cosine threshold without Qdrant", async () => {
  const config = semanticConfig({
    AI_PROVIDER: "gemini",
    GEMINI_API_KEY: "fixture",
    GEMINI_EMBED_MODEL: "gemini-embedding-001",
    RAG_SEARCH_MODE: "semantic",
    RAG_VECTOR_BACKEND: "mongodb",
    RAG_EMBEDDING_DIMENSIONS: "2",
  });
  assert.equal(config.backend, "mongodb");
  assert.equal(config.qdrant, null);
  const edition = {
    id: "approved",
    contentHash: "v1",
    title: "Fixture",
    language: "en",
  };
  const [passage] = chunkPage(
    edition,
    1,
    "An original fixture passage about water.",
  );
  type StoredPoint = {
    _id: string;
    revision: string;
    fingerprint: string;
    passage: typeof passage;
  };
  const stored = new Map<string, StoredPoint>();
  let definition: unknown;
  const collection = {
    createIndex: async () => "fixture",
    listSearchIndexes: () => ({
      toArray: async () =>
        definition
          ? [{ latestDefinition: definition, status: "READY", queryable: true }]
          : [],
    }),
    createSearchIndex: async (options: {
      type: string;
      definition: unknown;
    }) => {
      assert.equal(options.type, "vectorSearch");
      definition = options.definition;
    },
    find: () => ({ toArray: async () => [...stored.values()] }),
    bulkWrite: async (
      operations: { replaceOne: { replacement: StoredPoint } }[],
    ) => {
      for (const {
        replaceOne: { replacement },
      } of operations)
        stored.set(replacement._id, replacement);
    },
    countDocuments: async () => stored.size,
    aggregate: (
      pipeline: {
        $vectorSearch?: {
          index: string;
          queryVector: number[];
          filter: { revision: { $in: string[] } };
        };
      }[],
    ) => ({
      toArray: async () => {
        const stage = pipeline[0].$vectorSearch;
        assert.ok(stage);
        assert.equal(stage.index, "passage_vectors");
        assert.deepEqual(stage.queryVector, [1, 0]);
        const rows = [...stored.values()];
        assert.deepEqual(
          stage.filter.revision.$in,
          rows.map((row) => row.revision),
        );
        return [
          ...rows.map((row) => ({ ...row, score: 0.9 })),
          { ...rows[0], revision: "retired-revision", score: 1 },
        ];
      },
    }),
    deleteMany: async (filter: { editionId: string }) => {
      assert.equal(filter.editionId, edition.id);
      stored.clear();
    },
  };
  const db = {
    collection: (name: string) => {
      assert.equal(name, "atharv_vectors");
      return collection;
    },
  } as unknown as Db;
  const index = new MongoVectorIndex(db, config, [
    { _id: edition.id, contentHash: edition.contentHash },
  ]);
  await index.prepare();
  assert.deepEqual(await index.missing([passage]), [passage]);
  await index.upsert([{ passage, vector: [1, 0] }]);
  assert.deepEqual(await index.missing([passage]), []);
  assert.deepEqual(await index.info(), {
    status: "READY",
    queryable: true,
    points: 1,
  });
  const hits = await index.search([1, 0], [edition.id], 5);
  assert.deepEqual(hits, [{ passage, score: 0.8 }]);
  await index.deleteEdition(edition.id);
  assert.equal((await index.info())?.points, 0);
});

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

test("Gemini daily embedding quota stops indexing retries", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      {
        error: {
          details: [
            {
              violations: [
                {
                  quotaId:
                    "EmbedContentRequestsPerDayPerProjectPerModel-FreeTier",
                },
              ],
            },
          ],
        },
      },
      { status: 429 },
    ),
  );
  const embeddings = new HttpEmbeddings(
    semanticConfig({
      AI_PROVIDER: "gemini",
      GEMINI_API_KEY: "fixture",
      GEMINI_EMBED_MODEL: "gemini-embedding-001",
      RAG_SEARCH_MODE: "semantic",
      RAG_VECTOR_BACKEND: "mongodb",
      RAG_EMBEDDING_DIMENSIONS: "2",
    }),
  );
  await assert.rejects(
    embeddings.embed(["fixture"]),
    (error) => error instanceof ProviderRateLimitError && error.dailyQuota,
  );
  assert.equal(fetch.mock.callCount(), 1);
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
    await passages.createIndex(
      { text: "text" },
      { default_language: "none", language_override: "stemmingLanguage" },
    );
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
    const health = await evidenceHealth(db);
    assert.equal(health.mode, "semantic");
    assert.deepEqual(health.collection, { status: "green", points: 33 });
    const previousMode = process.env.RAG_SEARCH_MODE;
    process.env.RAG_SEARCH_MODE = "lexical";
    try {
      assert.deepEqual(await searchEvidence(db, "atlas"), [corpus[0]]);
      assert.deepEqual(await evidenceHealth(db), {
        mode: "lexical",
        readyEditions: 1,
      });
    } finally {
      if (previousMode === undefined) delete process.env.RAG_SEARCH_MODE;
      else process.env.RAG_SEARCH_MODE = previousMode;
    }

    await passages.updateOne(
      { _id: corpus[0].id },
      { $set: { text: "Changed without re-indexing" } },
    );
    assert.deepEqual(await searchEvidence(db, "नीला"), []);
    await sources.updateOne(
      { _id: edition.id },
      { $set: { contentHash: "replaced" } },
    );
    assert.deepEqual(await searchEvidence(db, "नीला"), []);
    await sources.updateOne(
      { _id: edition.id },
      { $set: { status: "retired", contentHash: edition.contentHash } },
    );
    assert.deepEqual(await searchEvidence(db, "shelf"), []);
    await deleteEditionVectors(db, edition.id);
    assert.equal(
      (await new QdrantIndex(semanticConfig(), []).info())?.points,
      0,
    );
  },
);
