import { z } from "zod";
import { libraryPassageSchema } from "./index";

const mongoId = z.string().regex(/^[a-f\d]{24}$/i);
export const chatRequestSchema = z.strictObject({
  text: z.string().trim().min(1).max(2000),
  language: z.enum(["en", "hi"]).optional(),
  conversationId: mongoId.optional(),
});
export const chatEditRequestSchema = chatRequestSchema
  .pick({ text: true })
  .extend({
    refreshResearch: z.boolean().optional(),
  });
export const chatKindSchema = z.enum([
  "extractive",
  "assisted",
  "insufficient",
  "greeting",
  "emergency",
  "medical",
  "unsupported",
]);
const evidenceSchema = z.object({
  answer: z.string(),
  sources: z.array(z.lazy(() => libraryPassageSchema)),
  kind: chatKindSchema,
});
export const chatResultSchema = evidenceSchema.extend({
  conversationId: mongoId,
  messageId: mongoId,
});
export const conversationSummarySchema = z.object({
  id: mongoId,
  title: z.string(),
});
export const chatTurnSchema = evidenceSchema.extend({
  id: mongoId,
  text: z.string(),
  language: z.enum(["en", "hi"]),
  rating: z.enum(["up", "down"]).optional(),
});
export const conversationDetailSchema = conversationSummarySchema.extend({
  turns: z.array(chatTurnSchema),
});
export const sharedChatSchema = z.object({
  title: z.string(),
  turns: chatTurnSchema.array(),
});
export const shareLinkSchema = z.object({
  token: z.string(),
  expiresAt: z.string(),
});
export const renameConversationSchema = z.strictObject({
  title: z.string().trim().min(1).max(100),
});
export const feedbackSchema = z.strictObject({
  conversationId: mongoId,
  messageId: mongoId,
  rating: z.enum(["up", "down"]),
  feedbackText: z.string().trim().max(1000).optional(),
});
export type ChatResult = z.infer<typeof chatResultSchema>;
export type ChatTurn = z.infer<typeof chatTurnSchema>;
export type ConversationDetail = z.infer<typeof conversationDetailSchema>;
export type ConversationSummary = z.infer<typeof conversationSummarySchema>;
