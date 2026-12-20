import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { libraryPassageSchema } from "@atharv/contracts";
import type { Embeddings, Passage, VectorIndex } from "./passages";

export function semanticConfigured(env = process.env) {
  const mode = env.RAG_SEARCH_MODE?.trim() || "auto";
  if (mode === "lexical") return false;
  if (mode === "semantic") return true;
  if (mode !== "auto")
    throw new Error("RAG_SEARCH_MODE must be lexical, semantic or auto");
  return Boolean(
    env.QDRANT_URL?.trim() || env.RAG_VECTOR_BACKEND === "mongodb",
  );
}

function serviceUrl(raw: string | undefined, name: string) {
  if (!raw) throw new Error(`Missing ${name}`);
  const url = new URL(raw);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    throw new Error(`Invalid ${name}`);
  return url.href.replace(/\/$/, "");
}

export function semanticConfig(env = process.env) {
  if (env.RAG_SEARCH_MODE?.trim() === "lexical")
    throw new Error("Vector indexing is disabled in lexical search mode");
  const gemini = env.AI_PROVIDER === "gemini" && !!env.GEMINI_EMBED_MODEL;
  const endpoint = gemini
    ? "https://generativelanguage.googleapis.com/v1beta"
    : serviceUrl(env.RAG_EMBEDDING_URL, "RAG_EMBEDDING_URL");
  const backend = z
    .enum(["mongodb", "qdrant"])
    .parse(
      env.RAG_VECTOR_BACKEND?.trim() ||
        (env.QDRANT_URL?.trim() ? "qdrant" : "mongodb"),
    );
  const qdrant =
    backend === "qdrant" ? serviceUrl(env.QDRANT_URL, "QDRANT_URL") : null;
  const model = gemini
    ? z
        .string()
        .regex(/^gemini-[\w.-]+$/)
        .parse(env.GEMINI_EMBED_MODEL)
    : z.string().trim().min(1).parse(env.RAG_EMBEDDING_MODEL);
  if (gemini && !env.GEMINI_API_KEY)
    throw new Error("Set GEMINI_API_KEY for Gemini embeddings");
  const dimensions = z.coerce
    .number()
    .int()
    .min(1)
    .max(65536)
    .parse(env.RAG_EMBEDDING_DIMENSIONS);
  const collection = z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,120}$/)
    .parse(
      backend === "mongodb"
        ? env.MONGODB_VECTOR_COLLECTION || "atharv_vectors"
        : env.QDRANT_COLLECTION || "atharv_passages",
    );
  const threshold = z.coerce
    .number()
    .min(-1)
    .max(1)
    .parse(env.RAG_SCORE_THRESHOLD || "0.65");
  const tokenPrice = env.RAG_EMBEDDING_USD_PER_MILLION_TOKENS
    ? z.coerce
        .number()
        .nonnegative()
        .parse(env.RAG_EMBEDDING_USD_PER_MILLION_TOKENS)
    : null;
  const profile =
    backend === "qdrant"
      ? digest([1, endpoint, model, dimensions, qdrant, collection])
      : digest([1, endpoint, model, dimensions, backend, collection]);
  return {
    backend,
    endpoint,
    gemini,
    model,
    dimensions,
    collection,
    qdrant,
    threshold,
    profile,
    tokenPrice,
    embeddingKey: gemini ? env.GEMINI_API_KEY : env.RAG_EMBEDDING_API_KEY,
    qdrantKey: env.QDRANT_API_KEY,
  };
}
export type Config = ReturnType<typeof semanticConfig>;

export function digest(parts: unknown[]) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

// Do not surface remote error bodies. They may contain private queries, passages or credentials.
export class ProviderRateLimitError extends Error {
  constructor(
    service: string,
    readonly dailyQuota: boolean,
  ) {
    super(
      `${service} returned HTTP 429${dailyQuota ? " (daily quota exhausted)" : ""}`,
    );
  }
}

async function request(
  service: string,
  url: string,
  init: RequestInit,
  allowed: number[] = [],
  policy = { timeoutMs: 10000, attempts: 3 },
) {
  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(policy.timeoutMs),
      });
    } catch {
      if (attempt + 1 >= policy.attempts)
        throw new Error(`${service} connection failed`);
      await delay(200 * 2 ** attempt);
      continue;
    }
    if (response.ok || allowed.includes(response.status)) return response;
    if (response.status === 429 && service === "Embedding provider") {
      const quota = z
        .object({
          error: z.object({
            details: z
              .array(
                z.object({
                  violations: z
                    .array(
                      z.object({
                        quotaId: z.string().optional(),
                        quotaMetric: z.string().optional(),
                      }),
                    )
                    .optional(),
                }),
              )
              .optional(),
          }),
        })
        .safeParse(await response.json().catch(() => null));
      const daily =
        quota.success &&
        (quota.data.error.details ?? []).some((detail) =>
          (detail.violations ?? []).some((violation) =>
            /per.?day|daily/i.test(
              `${violation.quotaId ?? ""} ${violation.quotaMetric ?? ""}`,
            ),
          ),
        );
      if (daily || attempt + 1 >= policy.attempts)
        throw new ProviderRateLimitError(service, daily);
    } else {
      await response.body?.cancel();
    }
    if (
      attempt + 1 >= policy.attempts ||
      (response.status !== 429 && response.status < 500)
    )
      throw new Error(`${service} returned HTTP ${response.status}`);
    const retryAfter = Number(response.headers.get("retry-after"));
    await delay(
      Math.min(3000, Math.max(200 * 2 ** attempt, retryAfter * 1000 || 0)),
    );
  }
}

export class HttpEmbeddings implements Embeddings {
  private requests = 0;
  private tokens = 0;
  private missingUsage = 0;
  constructor(
    private config: Config,
    private interactive = false,
  ) {}
  async embed(texts: string[]) {
    const { endpoint, model, embeddingKey, dimensions } = this.config;
    if (this.config.gemini) {
      const resource = `models/${model}`;
      const response = await request(
        "Embedding provider",
        `${endpoint}/${resource}:batchEmbedContents`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": embeddingKey!,
          },
          body: JSON.stringify({
            requests: texts.map((text) => ({
              model: resource,
              content: { parts: [{ text }] },
              outputDimensionality: dimensions,
            })),
          }),
        },
        [],
        this.interactive
          ? { timeoutMs: 5000, attempts: 1 }
          : { timeoutMs: 30000, attempts: 3 },
      );
      const data = z
        .object({
          embeddings: z
            .array(
              z.object({
                values: z
                  .array(z.number())
                  .length(dimensions)
                  .refine((vector) => vector.some((value) => value !== 0)),
              }),
            )
            .length(texts.length),
        })
        .parse(await response.json());
      this.requests++;
      this.missingUsage++;
      return data.embeddings.map(({ values }) => values);
    }
    const response = await request(
      "Embedding provider",
      endpoint,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(embeddingKey && { Authorization: "Bearer " + embeddingKey }),
        },
        body: JSON.stringify({
          model,
          input: texts,
          dimensions,
          encoding_format: "float",
        }),
      },
      [],
      this.interactive ? { timeoutMs: 5000, attempts: 1 } : undefined,
    );
    const data = z
      .object({
        data: z
          .array(
            z.object({
              index: z.number().int(),
              embedding: z.array(z.number()).length(dimensions),
            }),
          )
          .length(texts.length),
        usage: z
          .object({ total_tokens: z.number().int().nonnegative() })
          .nullish(),
      })
      .parse(await response.json());
    const vectors = data.data.sort((a, b) => a.index - b.index);
    if (
      vectors.some(
        (row, i) => row.index !== i || row.embedding.every((n) => n === 0),
      )
    )
      throw new Error("Invalid embedding response");
    this.requests++;
    if (data.usage) this.tokens += data.usage.total_tokens;
    else this.missingUsage++;
    return vectors.map((row) => row.embedding);
  }
  usage() {
    return {
      successfulBatches: this.requests,
      reportedTokens: this.tokens,
      batchesWithoutUsage: this.missingUsage,
      estimatedUsd:
        this.config.tokenPrice !== null && !this.missingUsage
          ? (this.tokens * this.config.tokenPrice) / 1000000
          : null,
    };
  }
}

export type SourceRevision = { _id: string; contentHash: string };

export class QdrantIndex implements VectorIndex {
  private revisions: Map<string, string>;
  constructor(
    private config: Config,
    sources: SourceRevision[],
  ) {
    if (!config.qdrant) throw new Error("Qdrant backend is not configured");
    this.revisions = new Map(
      sources.map((s) => [
        s._id,
        digest([config.profile, s._id, s.contentHash]),
      ]),
    );
  }
  private api(
    path: string,
    method = "GET",
    body?: unknown,
    allowed?: number[],
  ) {
    return request(
      "Qdrant",
      this.config.qdrant + "/collections/" + this.config.collection + path,
      {
        method,
        headers: {
          "Content-Type": "application/json",
          ...(this.config.qdrantKey && { "api-key": this.config.qdrantKey }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      allowed,
    );
  }
  async info() {
    const result = await this.api("", "GET", undefined, [404]);
    if (result.status === 404) return null;
    const { result: info } = z
      .object({
        result: z.object({
          status: z.string(),
          points_count: z.number().nullable(),
          config: z.object({
            params: z.object({
              vectors: z.object({ size: z.number(), distance: z.string() }),
            }),
          }),
        }),
      })
      .parse(await result.json());
    const vectors = info.config.params.vectors;
    if (
      vectors.size !== this.config.dimensions ||
      vectors.distance !== "Cosine"
    )
      throw new Error(
        "Qdrant collection configuration does not match the embedding dimensions and cosine distance",
      );
    return { status: info.status, points: info.points_count };
  }
  async prepare() {
    if (!(await this.info())) {
      await this.api(
        "",
        "PUT",
        { vectors: { size: this.config.dimensions, distance: "Cosine" } },
        [409],
      );
      await this.info();
    }
    for (const field of ["revision", "editionId"])
      await this.api("/index?wait=true", "PUT", {
        field_name: field,
        field_schema: "keyword",
      });
  }
  private point(p: Passage) {
    const revision = this.revisions.get(p.editionId);
    if (!revision) throw new Error("Edition outside index scope");
    const hash = digest([revision, p.id]);
    const id = [
      hash.slice(0, 8),
      hash.slice(8, 12),
      hash.slice(12, 16),
      hash.slice(16, 20),
      hash.slice(20, 32),
    ].join("-");
    const fingerprint = digest([
      p.id,
      p.editionId,
      p.title,
      p.language,
      p.page,
      p.text,
    ]);
    return { id, revision, fingerprint };
  }
  async missing(batch: Passage[]) {
    const points = batch.map((p) => this.point(p));
    const response = await this.api("/points", "POST", {
      ids: points.map((p) => p.id),
      with_payload: ["fingerprint"],
      with_vector: false,
    });
    const { result } = z
      .object({
        result: z.array(
          z.object({
            id: z.string(),
            payload: z.object({ fingerprint: z.string().optional() }),
          }),
        ),
      })
      .parse(await response.json());
    const existing = new Map(result.map((p) => [p.id, p.payload.fingerprint]));
    return batch.filter(
      (_, i) => existing.get(points[i].id) !== points[i].fingerprint,
    );
  }
  async upsert(records: { passage: Passage; vector: number[] }[]) {
    const points = records.map(({ passage, vector }) => {
      const { id, revision, fingerprint } = this.point(passage);
      return {
        id,
        vector,
        payload: {
          ...libraryPassageSchema.parse(passage),
          revision,
          fingerprint,
        },
      };
    });
    await this.api("/points?wait=true", "PUT", { points });
  }
  async search(vector: number[], editionIds: string[], limit: number) {
    const revisions = editionIds
      .map((id) => this.revisions.get(id))
      .filter((s): s is string => Boolean(s));
    if (!revisions.length) return [];
    const response = await this.api("/points/query", "POST", {
      query: vector,
      limit,
      with_payload: true,
      filter: { must: [{ key: "revision", match: { any: revisions } }] },
    });
    const { result } = z
      .object({
        result: z.object({
          points: z.array(
            z.object({
              score: z.number(),
              payload: libraryPassageSchema.extend({ revision: z.string() }),
            }),
          ),
        }),
      })
      .parse(await response.json());
    return result.points
      .filter(
        (p) => this.revisions.get(p.payload.editionId) === p.payload.revision,
      )
      .map((p) => ({
        passage: libraryPassageSchema.parse(p.payload),
        score: p.score,
      }));
  }
  async deleteEdition(editionId: string) {
    if (await this.info())
      await this.api("/points/delete?wait=true", "POST", {
        filter: { must: [{ key: "editionId", match: { value: editionId } }] },
      });
  }
}
