import { z } from "zod";
import { HouseholdProfileInputSchema, MemberSensitivitySchema } from "./household.types";
import { DirectImpactBreakdownSchema } from "./plan.types";

export const MaskTypeSchema = z.enum(["none", "surgical", "n95_kn95"]);
export type MaskType = z.infer<typeof MaskTypeSchema>;

export const ImpactSimulationInputSchema = z.object({
  profile: HouseholdProfileInputSchema,
  ambientPm25: z.number().min(0).max(1500),
  maskType: MaskTypeSchema.default("n95_kn95"),
  enableHepaPurifier: z.boolean().default(false),
  enableCorsiRosenthal: z.boolean().default(false),
  sealWindowsDuringPeak: z.boolean().default(true),
  useExhaustHoodWhenCooking: z.boolean().default(true),
  eliminateIncenseAndCandles: z.boolean().default(true),
  shiftCommuteToTransitOrEv: z.boolean().default(false),
  switchToInductionCooking: z.boolean().default(false),
  commuteDaysPerWeek: z.number().int().min(0).max(7).default(5),
});
export type ImpactSimulationInput = z.input<typeof ImpactSimulationInputSchema>;
export type ParsedImpactSimulationInput = z.infer<typeof ImpactSimulationInputSchema>;

export const MemberExposureBreakdownSchema = z.object({
  memberName: z.string().min(1),
  sensitivity: MemberSensitivitySchema,
  baselineDoseUg: z.number().nonnegative(),
  mitigatedDoseUg: z.number().nonnegative(),
  doseSavedUg: z.number().nonnegative(),
});
export type MemberExposureBreakdown = z.infer<typeof MemberExposureBreakdownSchema>;

export const ImpactSimulationResultSchema = z.object({
  indoorPm25BaselineUgM3: z.number().nonnegative(),
  indoorPm25MitigatedUgM3: z.number().nonnegative(),
  indoorReductionPct: z.number().min(0).max(100),
  impact: DirectImpactBreakdownSchema,
  memberExposureBreakdown: z.array(MemberExposureBreakdownSchema),
});
export type ImpactSimulationResult = z.infer<typeof ImpactSimulationResultSchema>;
