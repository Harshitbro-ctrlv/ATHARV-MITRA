import { readFile } from "node:fs/promises";
import { z } from "zod";

// Explicit edition names should guide retrieval rather than dominate text matches.
const namedEditions = [
  [
    "lad-1984-self-healing",
    /\b(?:dr\.?\s*)?vasant lad(?:['’]s)?\b|\bayurveda(?:\s*[:,–-]\s*|\s+)the science of self[- ]healing\b/giu,
  ],
  [
    "ncert-yoga-secondary-2015",
    /\bncert(?:['’]s)?(?:\s+secondary stage)?(?:\s+yoga book)?\b|\byoga\s*[:,–-]?\s*a healthy way of living\b/giu,
  ],
  [
    "ayush-nleam-2022",
    /\bnational list of essential ayush medicines(?:\s*\(?2022\)?)?\b|\bnleam\b/giu,
  ],
  [
    "ayush-edl-ayurveda-2013",
    /\b(?:2013\s+essential drugs list|essential drugs list(?:\s*[:–-]?\s*ayurveda)?\s*\(?2013\)?)\b/giu,
  ],
] as const;

export function sourceScope(query: string) {
  let topic = query;
  const editions: string[] = [];
  for (const [id, alias] of namedEditions) {
    const focused = topic.replace(alias, " ");
    if (focused !== topic) editions.push(id);
    topic = focused;
  }
  if (
    editions.some((id) => id.startsWith("ayush-")) &&
    /\b(?:purpose|why|objectives?|published)\b/iu.test(topic)
  )
    topic += " procurement stocking guidelines";
  return { editions, topic: topic.trim() || query };
}

const manifestSchema = z.object({
  sources: z.array(
    z.object({
      id: z.string().min(1),
      title: z.string().trim().min(1).optional(),
      language: z.string().trim().min(1).optional(),
      sha256: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
      status: z.enum([
        "pending-review",
        "bibliographic-only",
        "approved-for-processing",
        "approved-for-publication",
        "restricted",
        "rejected",
      ]),
      license: z.string().trim().min(1).optional(),
      licenseEvidence: z.string().trim().min(1).optional(),
      approvedAt: z.iso.date().optional(),
      verifiedBlankPages: z.array(z.number().int().min(1).max(5000)).optional(),
      excludedPages: z.array(z.number().int().min(1).max(5000)).optional(),
      permissions: z.object({
        indexing: z.boolean(),
        thirdParty: z.boolean(),
        excerpts: z.boolean(),
        redistribution: z.boolean(),
      }),
    }),
  ),
});

export async function publicationApproval(
  id: string,
  edition?: { title: string; language: string },
  path = process.env.CORPUS_MANIFEST_PATH,
) {
  const contents = path
    ? await readFile(path, "utf8")
    : process.env.CORPUS_MANIFEST_JSON;
  if (!contents?.trim()) return;
  const manifest = manifestSchema.parse(JSON.parse(contents));
  const entries = manifest.sources.filter((source) => source.id === id);
  if (entries.length !== 1) return;
  const [source] = entries;
  if (
    edition &&
    (edition.title !== source.title || edition.language !== source.language)
  )
    return;
  // The legacy ready state permits indexing, AI processing and public excerpts together.
  if (
    source.status === "approved-for-publication" &&
    source.license &&
    source.licenseEvidence &&
    source.approvedAt &&
    source.permissions.indexing &&
    source.permissions.thirdParty &&
    source.permissions.excerpts
  )
    return source.sha256 ? source : undefined;
}

export async function publicationHash(
  id: string,
  edition?: { title: string; language: string },
  path = process.env.CORPUS_MANIFEST_PATH,
) {
  return (await publicationApproval(id, edition, path))?.sha256;
}
