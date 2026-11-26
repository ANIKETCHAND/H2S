import { z } from "zod";
import { AqiStandardSchema } from "./air-quality.types";
import { MemberSensitivitySchema } from "./household.types";

export const RoutineStepSchema = z.object({
  id: z.string().min(1),
  timeWindow: z.string().min(1),
  title: z.string().min(1),
  action: z.string().min(1),
  rationale: z.string().min(1),
  targetGroups: z.array(MemberSensitivitySchema).min(1),
  priority: z.enum(["critical", "high", "recommended"]),
  estimatedPm25ReductionPct: z.number().min(0).max(100),
});
export type RoutineStep = z.infer<typeof RoutineStepSchema>;

export const IaqHackSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  category: z.enum(["filtration", "sealing", "cooking", "combustion_free", "ventilation"]),
  costTier: z.enum(["free", "low_cost_diy", "moderate"]),
  estimatedCostUsd: z.number().nonnegative(),
  effectivenessPct: z.number().min(0).max(100),
  steps: z.array(z.string().min(1)).min(1),
  safetyNote: z.string().min(1),
});
export type IaqHack = z.infer<typeof IaqHackSchema>;

export const SustainableAlternativeSchema = z.object({
  id: z.string().min(1),
  domain: z.enum(["commute", "cooking", "energy", "indoor_habits", "advocacy"]),
  currentHabit: z.string().min(1),
  recommendedSwap: z.string().min(1),
  co2eSavedKgPerWeek: z.number().nonnegative(),
  pm25SavedMgPerWeek: z.number().nonnegative(),
  noxSavedMgPerWeek: z.number().nonnegative(),
  feasibility: z.enum(["immediate", "short_term", "upgrade"]),
});
export type SustainableAlternative = z.infer<typeof SustainableAlternativeSchema>;

export const DirectImpactBreakdownSchema = z.object({
  pm25InhaledBaselineUg: z.number().nonnegative(),
  pm25InhaledMitigatedUg: z.number().nonnegative(),
  pm25DoseSavedUg: z.number().nonnegative(),
  cigaretteEquivalentReduced: z.number().nonnegative(),
  co2eSavedKg: z.number().nonnegative(),
  pm25EmittedSavedMg: z.number().nonnegative(),
  noxSavedMg: z.number().nonnegative(),
  community100HomesCo2eKg: z.number().nonnegative(),
  community100HomesPm25SavedG: z.number().nonnegative(),
});
export type DirectImpactBreakdown = z.infer<typeof DirectImpactBreakdownSchema>;

export const AiModeSchema = z.enum(["gemini-live", "deterministic-fallback"]);
export type AiMode = z.infer<typeof AiModeSchema>;

export const PromptTelemetrySchema = z.object({
  model: z.string().min(1),
  aiMode: AiModeSchema,
  latencyMs: z.number().nonnegative(),
  systemPromptPreview: z.string().min(1),
  contextDigest: z.string().min(1),
  schemaEnforced: z.boolean(),
});
export type PromptTelemetry = z.infer<typeof PromptTelemetrySchema>;

export const GeneratedSmogPlanSchema = z.object({
  id: z.string().min(1),
  profileId: z.string().min(1),
  generatedAtIso: z.string().min(1),
  city: z.string().min(1),
  aqi: z.number().int().nonnegative(),
  aqiStandard: AqiStandardSchema,
  summary: z.string().min(1),
  alertLevel: z.enum(["normal", "elevated", "high", "emergency"]),
  routineSteps: z.array(RoutineStepSchema).min(1),
  iaqHacks: z.array(IaqHackSchema).min(1),
  sustainableAlternatives: z.array(SustainableAlternativeSchema).min(1),
  directImpact: DirectImpactBreakdownSchema,
  telemetry: PromptTelemetrySchema,
});
export type GeneratedSmogPlan = z.infer<typeof GeneratedSmogPlanSchema>;
