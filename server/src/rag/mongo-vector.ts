import { MongoServerError, type Db } from "mongodb";
import { z } from "zod";
import { libraryPassageSchema } from "@atharv/contracts";
import type { Passage, VectorIndex } from "./passages";
import { digest, type Config, type SourceRevision } from "./providers";

interface Point {
  _id: string;
  profile: string;
  editionId: string;
  revision: string;
  fingerprint: string;
  passage: Passage;
  vector: number[];
}

const indexName = "passage_vectors";
const searchIndexSchema = z.object({
  status: z.string(),
  queryable: z.boolean(),
  latestDefinition: z.object({
    fields: z.array(
      z.object({
        type: z.string(),
        path: z.string(),
        numDimensions: z.number().optional(),
        similarity: z.string().optional(),
      }),
    ),
  }),
});

export class MongoVectorIndex implements VectorIndex {
  private points;
  private revisions: Map<string, string>;

  constructor(
    db: Db,
    private config: Config,
    sources: SourceRevision[],
  ) {
    this.points = db.collection<Point>(config.collection);
    this.revisions = new Map(
      sources.map((source) => [
        source._id,
        digest([config.profile, source._id, source.contentHash]),
      ]),
    );
  }

  private async searchIndex() {
    let index;
    try {
      [index] = await this.points.listSearchIndexes(indexName).toArray();
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 26) return null;
      throw error;
    }
    if (!index) return null;
    const metadata = searchIndexSchema.parse(index);
    const fields = metadata.latestDefinition.fields;
    if (
      !Array.isArray(fields) ||
      !fields.some(
        (field) =>
          field.type === "vector" &&
          field.path === "vector" &&
          field.numDimensions === this.config.dimensions &&
          field.similarity === "cosine",
      ) ||
      !fields.some(
        (field) => field.type === "filter" && field.path === "revision",
      )
    ) {
      throw new Error(
        "MongoDB vector index definition is incompatible; use a new vector collection",
      );
    }
    return metadata;
  }

  async prepare() {
    await this.points.createIndex({ editionId: 1 });
    await this.points.createIndex({ profile: 1 });
    if (!(await this.searchIndex())) {
      try {
        await this.points.createSearchIndex({
          name: indexName,
          type: "vectorSearch",
          definition: {
            fields: [
              {
                type: "vector",
                path: "vector",
                numDimensions: this.config.dimensions,
                similarity: "cosine",
              },
              { type: "filter", path: "revision" },
            ],
          },
        });
      } catch (error) {
        // A concurrent indexing worker may have created the same index.
        if (!(await this.searchIndex())) throw error;
      }
    }
  }

  async info() {
    const index = await this.searchIndex();
    if (!index) return null;
    return {
      status: index.status,
      queryable: index.queryable === true,
      points: await this.points.countDocuments({
        profile: this.config.profile,
      }),
    };
  }

  private identity(passage: Passage) {
    const revision = this.revisions.get(passage.editionId);
    if (!revision) throw new Error("Edition outside index scope");
    return {
      _id: digest([revision, passage.id]),
      revision,
      fingerprint: digest([
        passage.id,
        passage.editionId,
        passage.title,
        passage.language,
        passage.page,
        passage.text,
      ]),
    };
  }

  async missing(batch: Passage[]) {
    const identities = batch.map((p) => this.identity(p));
    const rows = await this.points
      .find(
        { _id: { $in: identities.map((p) => p._id) } },
        { projection: { fingerprint: 1 } },
      )
      .toArray();
    const existing = new Map(rows.map((p) => [p._id, p.fingerprint]));
    return batch.filter(
      (_, i) => existing.get(identities[i]._id) !== identities[i].fingerprint,
    );
  }

  async upsert(records: { passage: Passage; vector: number[] }[]) {
    if (!records.length) return;
    await this.points.bulkWrite(
      records.map(({ passage, vector }) => {
        const identity = this.identity(passage);
        if (
          vector.length !== this.config.dimensions ||
          !vector.every(Number.isFinite)
        )
          throw new Error("Invalid MongoDB vector dimensions");
        return {
          replaceOne: {
            filter: { _id: identity._id },
            replacement: {
              ...identity,
              profile: this.config.profile,
              editionId: passage.editionId,
              passage: libraryPassageSchema.parse(passage),
              vector,
            },
            upsert: true,
          },
        };
      }),
    );
  }

  async search(vector: number[], editionIds: string[], limit: number) {
    const revisions = editionIds.flatMap((id) => {
      const revision = this.revisions.get(id);
      return revision ? [revision] : [];
    });
    if (!revisions.length) return [];
    const hits = await this.points
      .aggregate<{ passage: Passage; revision: string; score: number }>(
        [
          {
            $vectorSearch: {
              index: indexName,
              path: "vector",
              queryVector: vector,
              numCandidates: Math.max(100, limit * 20),
              limit,
              filter: { revision: { $in: revisions } },
            },
          },
          {
            $project: {
              _id: 0,
              passage: 1,
              revision: 1,
              score: { $meta: "vectorSearchScore" },
            },
          },
        ],
        { maxTimeMS: 5000 },
      )
      .toArray();
    return hits
      .filter(
        (hit) => this.revisions.get(hit.passage.editionId) === hit.revision,
      )
      .map((hit) => ({
        passage: libraryPassageSchema.parse(hit.passage),
        score: 2 * hit.score - 1,
      }));
  }

  async deleteEdition(editionId: string) {
    await this.points.deleteMany({ editionId });
  }
}
