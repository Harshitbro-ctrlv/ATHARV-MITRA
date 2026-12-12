import { z } from "zod";

export const mediaByteLimit = 4 * 1024 * 1024;
export const imageTypes = ["image/jpeg", "image/png"] as const;
export const audioTypes = [
  "audio/webm",
  "audio/mp4",
  "audio/wav",
  "audio/ogg",
] as const;
export const mediaLanguageSchema = z.enum(["en", "hi"]);
export type MediaLanguage = z.infer<typeof mediaLanguageSchema>;
export const mediaStatusSchema = z.object({
  vision: z.boolean(),
  transcription: z.boolean(),
  speech: z.boolean(),
  provider: z.literal("OpenAI").nullable(),
});
export const observationSchema = z.object({
  observation: z.string(),
  guidance: z.string(),
});
export const transcriptSchema = z.object({
  text: z.string().trim().min(1).max(8000),
});
export const speechInputSchema = z
  .object({
    text: z.string().trim().min(1).max(4000),
    language: mediaLanguageSchema,
  })
  .strict();
export type MediaStatus = z.infer<typeof mediaStatusSchema>;
export type Observation = z.infer<typeof observationSchema>;
