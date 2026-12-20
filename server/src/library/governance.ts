import { readFile } from "node:fs/promises";
import { z } from "zod";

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
