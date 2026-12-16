import { z } from "zod";

export const editionIdSchema = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,95}$/i);
export const maxPdfBytes = 32 * 1024 * 1024;
export const editionApprovalSchema = z.strictObject({
  id: editionIdSchema,
  title: z.string().trim().min(1).max(180),
  language: z
    .string()
    .trim()
    .regex(/^[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/),
  rights: z.string().trim().min(1).max(300),
  approved: z.literal(true),
});
const count = z.number().int().nonnegative();
export const adminDashboardSchema = z.object({
  users: count,
  conversations: count,
  turns: count,
  helpful: count,
  unhelpful: count,
  readyDocuments: count,
  passages: count,
  textIndex: z.boolean(),
  uploadAvailable: z.boolean(),
  semanticAvailable: z.boolean(),
  uploadMessage: z.string(),
});
export const adminUserSchema = z.object({
  _id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.enum(["admin", "user"]),
  createdAt: z.string(),
});
export const adminFeedbackSchema = z.object({
  conversationId: z.string(),
  turnId: z.string(),
  rating: z.enum(["up", "down"]),
  feedbackText: z.string().optional(),
  createdAt: z.string(),
});
export const adminDocumentSchema = z.object({
  _id: z.string(),
  title: z.string(),
  language: z.string(),
  rights: z.string().optional(),
  status: z.string(),
  pages: count.optional(),
  reviewCount: count,
  processedPages: count.optional(),
  indexedAt: z.string().nullable(),
});
export const reviewPageSchema = z.object({
  page: z.number().int().positive(),
  ocrConfidence: z.number().min(0).max(100).nullable().optional(),
  chunks: z.array(z.string()),
  more: z.boolean(),
});
export type ReviewPage = z.infer<typeof reviewPageSchema>;
export type AdminDashboard = z.infer<typeof adminDashboardSchema>;
export type AdminDocument = z.infer<typeof adminDocumentSchema>;
export type EditionApproval = z.infer<typeof editionApprovalSchema>;

function pageSchema<T extends z.ZodType>(schema: T) {
  return z.object({ items: z.array(schema), next: z.string().nullable() });
}
async function request<T>(
  base: string,
  token: string,
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
) {
  const response = await fetch(base + "/admin" + path, {
    ...init,
    headers: { Authorization: "Bearer " + token, ...init?.headers },
    cache: "no-store",
  });
  const payload = await response.json();
  if (!response.ok)
    throw new Error(
      payload.error?.message || "Administration service unavailable",
    );
  return z.object({ success: z.literal(true), data: schema }).parse(payload)
    .data;
}
const query = (after?: string) =>
  after ? "?after=" + encodeURIComponent(after) : "";

export const admin = {
  dashboard: (base: string, token: string) =>
    request(base, token, "/dashboard", adminDashboardSchema),
  documents: (base: string, token: string, after?: string) =>
    request(
      base,
      token,
      "/documents" + query(after),
      pageSchema(adminDocumentSchema),
    ),
  users: (base: string, token: string, after?: string) =>
    request(base, token, "/users" + query(after), pageSchema(adminUserSchema)),
  feedback: (base: string, token: string, after?: string) =>
    request(
      base,
      token,
      "/feedback" + query(after),
      pageSchema(adminFeedbackSchema),
    ),
  import: (
    base: string,
    token: string,
    approval: EditionApproval,
    file: Blob,
  ) => {
    if (file.size === 0 || file.size > maxPdfBytes)
      throw new Error("Choose a PDF up to 32 MiB.");
    const metadata = JSON.stringify(editionApprovalSchema.parse(approval));
    return request(base, token, "/documents", adminDocumentSchema, {
      method: "POST",
      headers: {
        "Content-Type": "application/pdf",
        "X-Edition-Metadata": encodeURIComponent(metadata),
      },
      body: file,
    });
  },
  review: (base: string, token: string, id: string, offset: number) =>
    request(
      base,
      token,
      "/documents/" + encodeURIComponent(id) + "/review?offset=" + offset,
      reviewPageSchema,
    ),
  approvePage: (base: string, token: string, id: string, page: number) =>
    request(
      base,
      token,
      "/documents/" + encodeURIComponent(id) + "/review",
      z.null(),
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ page }),
      },
    ),
  process: (base: string, token: string, id: string) =>
    request(
      base,
      token,
      "/documents/" + encodeURIComponent(id) + "/process",
      z.null(),
      { method: "POST" },
    ),
  remove: (base: string, token: string, id: string) =>
    request(base, token, "/documents/" + encodeURIComponent(id), z.null(), {
      method: "DELETE",
    }),
};
