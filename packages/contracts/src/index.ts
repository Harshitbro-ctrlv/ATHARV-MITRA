import { z } from "zod";
export const healthSchema = z.object({
  service: z.literal("atharv-mitra"),
  status: z.literal("ok"),
});
export const errorSchema = z.object({
  success: z.literal(false),
  error: z.object({ code: z.string(), message: z.string() }),
});
export const healthResponse = z.object({
  success: z.literal(true),
  data: healthSchema,
});
export type Health = z.infer<typeof healthSchema>;

export async function getHealth(
  baseUrl: string,
  signal?: AbortSignal,
): Promise<Health> {
  const response = await fetch(baseUrl.replace(/\/$/, "") + "/health", {
    signal,
  });
  if (!response.ok) throw new Error("The knowledge service is unavailable.");
  return healthResponse.parse(await response.json()).data;
}

export const loginSchema = z
  .object({
    email: z
      .email()
      .max(254)
      .transform((value) => value.toLowerCase()),
    password: z.string().min(1).max(72),
  })
  .strict();
export const registerSchema = loginSchema.extend({
  name: z.string().trim().min(1).max(100),
  password: z
    .string()
    .min(12)
    .max(72)
    .refine((value) => new TextEncoder().encode(value).length <= 72),
});
export const profileSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    preferredLanguage: z.enum(["en", "hi"]).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0);

const identitySchema = z.object({ name: z.string(), email: z.email() });
export const userProfileSchema = identitySchema.extend({
  role: z.enum(["user", "admin"]),
  preferredLanguage: z.enum(["en", "hi"]),
});
export const emptyResultSchema = z.null();
export const authAccessSchema = z.object({ accessToken: z.string() });
export const googleChallengeSchema = z.object({
  clientId: z.string(),
  nonce: z.string(),
});
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function accountRequest<T>(
  base: string,
  path: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  schema: z.ZodType<T>,
  body?: unknown,
  accessToken?: string,
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (accessToken) headers.Authorization = "Bearer " + accessToken;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(base + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "include",
      signal: controller.signal,
    });
    const payload: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const error = errorSchema.safeParse(payload);
      throw new ApiError(
        response.status,
        error.success ? error.data.error.message : "Account request failed",
      );
    }
    return z.object({ success: z.literal(true), data: schema }).parse(payload)
      .data;
  } finally {
    clearTimeout(timer);
  }
}
export const accounts = {
  register: (base: string, input: z.input<typeof registerSchema>) =>
    accountRequest(
      base,
      "/auth/register",
      "POST",
      identitySchema,
      registerSchema.parse(input),
    ),
  login: (base: string, input: z.input<typeof loginSchema>) =>
    accountRequest(
      base,
      "/auth/login",
      "POST",
      authAccessSchema,
      loginSchema.parse(input),
    ),
  refresh: (base: string) =>
    accountRequest(base, "/auth/refresh", "POST", authAccessSchema, {}),
  profile: (base: string, token: string) =>
    accountRequest(
      base,
      "/users/me",
      "GET",
      userProfileSchema,
      undefined,
      token,
    ),
  logout: (base: string) =>
    accountRequest(base, "/auth/logout", "POST", z.null(), {}),
};

export const libraryQuerySchema = z.string().trim().min(1).max(160);
export function isApprovedSourceUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.port &&
      [
        "medlineplus.gov",
        "en.wikipedia.org",
        "hi.wikipedia.org",
        "www.who.int",
        "neiah.ayush.gov.in",
        "www.nccih.nih.gov",
        "www.niddk.nih.gov",
        "www.cdc.gov",
        "www.nhs.uk",
        "aiia.gov.in",
        "www.ngo.ayush.gov.in",
        "www.nmpb.ayush.gov.in",
        "www.ncbi.nlm.nih.gov",
        "cari.gov.in",
      ].includes(url.hostname)
    );
  } catch {
    return false;
  }
}
export const libraryPassageSchema = z.object({
  id: z.string(),
  editionId: z.string(),
  title: z.string(),
  language: z.string(),
  text: z.string(),
  page: z.number().int().positive(),
  section: z.string().optional(),
  webUrl: z.url().refine(isApprovedSourceUrl).optional(),
  sourceLicense: z.enum(["public-domain", "CC BY-SA 4.0"]).optional(),
});
export type LibraryPassage = z.infer<typeof libraryPassageSchema>;
export function searchPassages(base: string, q: string, token: string) {
  return accountRequest(
    base,
    "/library/search?q=" + encodeURIComponent(libraryQuerySchema.parse(q)),
    "GET",
    z.array(libraryPassageSchema),
    undefined,
    token,
  );
}

export * from "./chat";
export * from "./media";
export * from "./admin";
