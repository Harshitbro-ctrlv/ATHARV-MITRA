import { z } from "zod";
import type { Passage } from "./passages";
import { answerQuestion } from "../chat/answer";
import type { EvidenceSelector } from "../chat/provider";

const unique = (items: string[]) => new Set(items).size === items.length;
export const evaluationSet = z.object({
  reviewedBy: z.string().trim().min(1),
  editionNotes: z.string().trim().min(1),
  cases: z
    .array(
      z.object({
        id: z.string().trim().min(1),
        language: z.enum(["en", "hi"]),
        query: z.string().trim().min(1).max(2000),
        relevantPassageIds: z.array(z.string().min(1)).refine(unique),
      }),
    )
    .min(1)
    .refine((rows) => unique(rows.map((r) => r.id)), "Case IDs must be unique"),
});

function ratio(a: number, b: number) {
  return b ? a / b : null;
}

export async function evaluate(
  dataset: unknown,
  search: (query: string, searchPhrase?: string) => Promise<Passage[]>,
  selector?: EvidenceSelector,
) {
  const { reviewedBy, editionNotes, cases } = evaluationSet.parse(dataset);
  const k = 5;
  let correct = 0,
    recall = 0,
    answerable = 0,
    abstained = 0,
    citations = 0,
    relevantCitations = 0,
    validCitations = 0;
  const rows = [];
  for (const item of cases) {
    const start = performance.now();
    let hits: Passage[] = [];
    let retrievalMs = 0;
    const answer = await answerQuestion(
      item.query,
      item.language,
      async (query, phrase) => {
        const retrievalStart = performance.now();
        hits = (await search(query, phrase)).slice(0, k);
        retrievalMs = performance.now() - retrievalStart;
        return hits;
      },
      selector,
    );
    const elapsedMs = performance.now() - start;
    const relevant = new Set(item.relevantPassageIds);
    const found = new Set(
      hits.filter((p) => relevant.has(p.id)).map((p) => p.id),
    ).size;
    if (relevant.size) {
      answerable++;
      correct += found;
      recall += found / relevant.size;
    } else if (answer.kind === "insufficient") abstained++;
    for (const source of answer.sources) {
      citations++;
      if (
        hits.some(
          (p) =>
            p.id === source.id &&
            p.page === source.page &&
            p.editionId === source.editionId &&
            p.text === source.text,
        )
      )
        validCitations++;
      if (relevant.has(source.id)) relevantCitations++;
    }
    rows.push({ ...item, retrievalMs, elapsedMs, hits, answer });
  }
  const latencies = rows.map((row) => row.elapsedMs).sort((a, b) => a - b);
  return {
    reviewedBy,
    editionNotes,
    k,
    cases: rows.length,
    answerable,
    precisionAtK: ratio(correct, k * answerable),
    recallAtK: ratio(recall, answerable),
    abstentionOnUnanswerable: ratio(abstained, cases.length - answerable),
    citationValidity: ratio(validCitations, citations),
    citationRelevance: ratio(relevantCitations, citations),
    p95EndToEndMs: latencies[Math.ceil(latencies.length * 0.95) - 1],
    rows,
  };
}

export function scoreHumanReview(input: unknown) {
  const rating = z.number().int().min(1).max(5);
  const review = z
    .object({
      reviewedBy: z.string().trim().min(1),
      rows: z
        .array(
          z.object({
            id: z.string().min(1),
            faithfulness: rating.nullable(),
            contextRelevance: rating.nullable(),
          }),
        )
        .min(1)
        .refine(
          (rows) => unique(rows.map((r) => r.id)),
          "Case IDs must be unique",
        ),
    })
    .parse(input);
  function summary(field: "faithfulness" | "contextRelevance") {
    const scores = review.rows.flatMap((r) =>
      r[field] === null ? [] : [r[field]],
    );
    return {
      rated: scores.length,
      mean: ratio(
        scores.reduce((a, b) => a + b, 0),
        scores.length,
      ),
    };
  }
  return {
    reviewedBy: review.reviewedBy,
    faithfulness: summary("faithfulness"),
    contextRelevance: summary("contextRelevance"),
  };
}
