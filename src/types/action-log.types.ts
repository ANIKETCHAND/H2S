import { z } from "zod";

export const ActionCategorySchema = z.enum([
  "filtration",
  "ventilation",
  "masking",
  "cooking",
  "commute",
  "combustion_free",
]);
export type ActionCategory = z.infer<typeof ActionCategorySchema>;

export const ActionLogInputSchema = z.object({
  profileId: z.string().trim().min(1).max(128),
  actionKey: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(160),
  category: ActionCategorySchema,
  pm25DoseSavedUg: z.number().nonnegative().max(1_000_000).default(0),
  co2eSavedKg: z.number().nonnegative().max(1_000_000).default(0),
  pm25EmittedSavedMg: z.number().nonnegative().max(1_000_000).default(0),
  notes: z.string().trim().max(300).optional(),
});
export type ActionLogInput = z.input<typeof ActionLogInputSchema>;
export type ParsedActionLogInput = z.infer<typeof ActionLogInputSchema>;

export const ActionLogRecordSchema = z.object({
  id: z.string().min(1),
  profileId: z.string().min(1),
  actionKey: z.string().min(1),
  title: z.string().min(1),
  category: ActionCategorySchema,
  pm25DoseSavedUg: z.number().nonnegative(),
  co2eSavedKg: z.number().nonnegative(),
  pm25EmittedSavedMg: z.number().nonnegative(),
  notes: z.string().optional(),
  completedAtIso: z.string().min(1),
});
export type ActionLogRecord = z.infer<typeof ActionLogRecordSchema>;

export const CommunitySummarySchema = z.object({
  totalActionsLogged: z.number().int().nonnegative(),
  activeHouseholds: z.number().int().nonnegative(),
  totalPm25DoseSavedUg: z.number().nonnegative(),
  totalCo2eSavedKg: z.number().nonnegative(),
  totalPm25EmittedSavedMg: z.number().nonnegative(),
  cigaretteEquivalentsAvoided: z.number().nonnegative(),
  projected100HomesCo2eKg: z.number().nonnegative(),
  projected100HomesPm25SavedG: z.number().nonnegative(),
  recentActions: z.array(ActionLogRecordSchema),
});
export type CommunitySummary = z.infer<typeof CommunitySummarySchema>;
