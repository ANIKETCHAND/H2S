import { z } from "zod";
import { AqiStandardSchema } from "./air-quality.types";
import { AiModeSchema, PromptTelemetrySchema } from "./plan.types";

export const ChatRoleSchema = z.enum(["user", "assistant"]);
export type ChatRole = z.infer<typeof ChatRoleSchema>;

export const ChatMessageRecordSchema = z.object({
  id: z.string().min(1),
  profileId: z.string().min(1),
  role: ChatRoleSchema,
  content: z.string().min(1),
  createdAtIso: z.string().min(1),
  aiMode: AiModeSchema.optional(),
  citedMetricDigest: z.string().optional(),
});
export type ChatMessageRecord = z.infer<typeof ChatMessageRecordSchema>;

export const ChatRequestSchema = z
  .object({
    profileId: z.string().trim().min(1).max(128),
    message: z.string().trim().min(1).max(2000),
    aqiStandard: AqiStandardSchema.optional(),
    standard: AqiStandardSchema.optional(),
    city: z.string().trim().min(1).max(120).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lon: z.number().min(-180).max(180).optional(),
  })
  .refine(
    (val) =>
      (val.lat === undefined && val.lon === undefined) ||
      (val.lat !== undefined && val.lon !== undefined),
    {
      message: "Both lat and lon must be provided together.",
    }
  );
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const ChatResponseSchema = z.object({
  userMessage: ChatMessageRecordSchema,
  assistantMessage: ChatMessageRecordSchema,
  suggestedFollowUps: z.array(z.string().min(1)),
  telemetry: PromptTelemetrySchema,
});
export type ChatResponse = z.infer<typeof ChatResponseSchema>;
