import { z } from "zod";
import { AqiStandardSchema } from "./air-quality.types";

export interface HealthStatus {
  ok: boolean;
  database: boolean;
  aiConfigured: boolean;
  googleOAuthConfigured?: boolean;
  timestampIso: string;
}

export const GenerateRoutineRequestSchema = z
  .object({
    profileId: z.string().trim().min(1),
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
export type GenerateRoutineRequest = z.infer<typeof GenerateRoutineRequestSchema>;
