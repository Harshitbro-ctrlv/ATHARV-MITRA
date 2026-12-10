import { createHash } from "node:crypto";

export interface Edition {
  id: string;
  title: string;
  language: string;
  contentHash: string;
}
export interface Passage {
  id: string;
  editionId: string;
  title: string;
  page: number;
  language: string;
  text: string;
}
export function chunkPage(
  edition: Edition,
  page: number,
  raw: string,
  size = 1200,
  overlap = 120,
): Passage[] {
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(size) ||
    size < 1 ||
    !Number.isInteger(overlap) ||
    overlap < 0 ||
    overlap >= size
  )
    throw new Error("Invalid chunk parameters");
  const text = Array.from(raw.normalize("NFC").replace(/\s+/gu, " ").trim());
  const passages: Passage[] = [];
  for (let start = 0; start < text.length; start += size - overlap) {
    const id = createHash("sha256")
      .update(
        JSON.stringify([
          edition.id,
          edition.contentHash,
          page,
          start,
          size,
          overlap,
        ]),
      )
      .digest("hex");
    passages.push({
      id,
      editionId: edition.id,
      title: edition.title,
      page,
      language: edition.language,
      text: text.slice(start, start + size).join(""),
    });
    if (start + size >= text.length) break;
  }
  return passages;
}

export interface Embeddings {
  embed(texts: string[]): Promise<number[][]>;
}
export interface VectorIndex {
  upsert(records: { passage: Passage; vector: number[] }[]): Promise<void>;
  search(
    vector: number[],
    editionIds: string[],
    limit: number,
  ): Promise<{ passage: Passage; score: number }[]>;
}
export async function indexPassages(
  passages: Passage[],
  embeddings: Embeddings,
  index: VectorIndex,
) {
  for (let offset = 0; offset < passages.length; offset += 32) {
    const batch = passages.slice(offset, offset + 32);
    const vectors = await embeddings.embed(batch.map((p) => p.text));
    if (
      vectors.length !== batch.length ||
      vectors.some(
        (v) =>
          v.length === 0 ||
          v.length !== vectors[0].length ||
          !v.every(Number.isFinite),
      )
    )
      throw new Error("Invalid embedding batch");
    await index.upsert(
      batch.map((passage, i) => ({ passage, vector: vectors[i] })),
    );
  }
}
export async function retrieve(
  query: string,
  approvedEditions: string[],
  embeddings: Embeddings,
  index: VectorIndex,
  threshold: number,
  limit = 5,
) {
  if (
    !Number.isFinite(threshold) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50
  )
    throw new Error("Invalid search parameters");
  if (!approvedEditions.length || !query.trim()) return [];
  const [vector] = await embeddings.embed([query.trim()]);
  if (!vector?.length || !vector.every(Number.isFinite))
    throw new Error("Invalid query embedding");
  const hits = await index.search(vector, approvedEditions, limit);
  const seen = new Set<string>();
  return hits
    .filter(({ passage, score }) => {
      if (
        !Number.isFinite(score) ||
        score < threshold ||
        !approvedEditions.includes(passage.editionId) ||
        seen.has(passage.id)
      )
        return false;
      seen.add(passage.id);
      return true;
    })
    .slice(0, limit)
    .map((hit) => hit.passage);
}

export function resolveCitations(
  retrieved: Passage[],
  quoted: { id: string; quote: string }[],
) {
  const available = new Map(retrieved.map((p) => [p.id, p]));
  return quoted.map(({ id, quote }) => {
    const passage = available.get(id);
    if (!passage || !quote.trim() || !passage.text.includes(quote))
      throw new Error("Unverified evidence");
    return {
      id,
      editionId: passage.editionId,
      title: passage.title,
      page: passage.page,
      quote,
    };
  });
}
