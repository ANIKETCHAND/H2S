import { z } from "zod";

// ---------------------------------------------------------------------------
// Air Quality & Meteorology Telemetry
// ---------------------------------------------------------------------------

export const AqiStandardSchema = z.enum(["US_EPA", "INDIA_CPCB"]);
export type AqiStandard = z.infer<typeof AqiStandardSchema>;

export const InversionRiskSchema = z.enum(["low", "moderate", "high", "severe"]);
export type InversionRisk = z.infer<typeof InversionRiskSchema>;

export const PollutantKeySchema = z.enum(["pm25", "pm10", "no2", "o3", "so2", "co"]);
export type PollutantKey = z.infer<typeof PollutantKeySchema>;

export const PollutantMetricsSchema = z.object({
  pm25: z.number().nonnegative(),
  pm10: z.number().nonnegative(),
  no2: z.number().nonnegative(),
  o3: z.number().nonnegative(),
  so2: z.number().nonnegative(),
  co: z.number().nonnegative(),
});
export type PollutantMetrics = z.infer<typeof PollutantMetricsSchema>;

export const HourlyForecastPointSchema = z.object({
  timestampIso: z.string().min(1),
  hourLabel: z.string().min(1),
  aqi: z.number().int().nonnegative(),
  pm25: z.number().nonnegative(),
  pm10: z.number().nonnegative(),
  inversionRisk: InversionRiskSchema,
  temperatureC: z.number().optional(),
  windSpeedKmh: z.number().nonnegative().optional(),
  boundaryLayerHeightM: z.number().nonnegative().optional(),
  ventilationWindowOpen: z.boolean(),
});
export type HourlyForecastPoint = z.infer<typeof HourlyForecastPointSchema>;

export const AirQualityDataSourceSchema = z.enum([
  "google-air-quality",
  "open-meteo",
  "deterministic-fallback",
]);
export type AirQualityDataSource = z.infer<typeof AirQualityDataSourceSchema>;

export const AirQualityReportSchema = z.object({
  city: z.string().min(1),
  country: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  observedAtIso: z.string().min(1),
  source: AirQualityDataSourceSchema,
  standard: AqiStandardSchema,
  aqi: z.number().int().nonnegative(),
  usEpaAqi: z.number().int().nonnegative(),
  indiaCpcbAqi: z.number().int().nonnegative(),
  category: z.string().min(1),
  dominantPollutant: PollutantKeySchema,
  pollutants: PollutantMetricsSchema,
  inversionRisk: InversionRiskSchema,
  inversionReason: z.string().min(1),
  bestVentilationWindow: z.string().min(1),
  healthAdvisory: z.string().min(1),
  hourlyForecast: z.array(HourlyForecastPointSchema),
});
export type AirQualityReport = z.infer<typeof AirQualityReportSchema>;

// ---------------------------------------------------------------------------
// Household Profile & Vulnerability Modeling
// ---------------------------------------------------------------------------

export const MemberSensitivitySchema = z.enum([
  "infant_child",
  "elderly",
  "asthma_copd",
  "pregnant",
  "outdoor_worker",
  "general",
]);
export type MemberSensitivity = z.infer<typeof MemberSensitivitySchema>;

export const HouseholdMemberSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(80),
  ageYears: z.number().int().min(0).max(120),
  sensitivity: MemberSensitivitySchema,
  outdoorHoursDaily: z.number().min(0).max(24).optional(),
  notes: z.string().trim().max(240).optional(),
});
export type HouseholdMember = z.infer<typeof HouseholdMemberSchema>;

export const HomeTypeSchema = z.enum([
  "apartment",
  "independent_house",
  "townhouse",
  "studio",
  "dorm",
]);
export type HomeType = z.infer<typeof HomeTypeSchema>;

export const VentilationTypeSchema = z.enum([
  "natural_windows",
  "split_ac_recirculating",
  "central_hvac_filtered",
  "cross_ventilation",
  "mixed",
]);
export type VentilationType = z.infer<typeof VentilationTypeSchema>;

export const StoveTypeSchema = z.enum([
  "lpg_gas",
  "piped_natural_gas",
  "induction_electric",
  "biomass_solid_fuel",
  "mixed",
]);
export type StoveType = z.infer<typeof StoveTypeSchema>;

export const CommuteModeSchema = z.enum([
  "car_petrol_diesel",
  "car_ev",
  "two_wheeler",
  "public_transit",
  "walk_cycle",
  "work_from_home",
]);
export type CommuteMode = z.infer<typeof CommuteModeSchema>;

export const HouseholdProfileInputSchema = z.object({
  city: z.string().trim().min(1).max(120),
  country: z.string().trim().min(1).max(120),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  homeType: HomeTypeSchema,
  ventilationType: VentilationTypeSchema,
  hasHepaPurifier: z.boolean(),
  hasCorsiRosenthal: z.boolean(),
  stoveType: StoveTypeSchema,
  hasExhaustHood: z.boolean(),
  commuteMode: CommuteModeSchema,
  commuteKmDaily: z.number().min(0).max(300),
  usesIncense: z.boolean(),
  usesCandles: z.boolean(),
  members: z.array(HouseholdMemberSchema).min(1).max(20),
  aqiStandard: AqiStandardSchema.optional(),
});
export type HouseholdProfileInput = z.infer<typeof HouseholdProfileInputSchema>;

export const HouseholdProfileSchema = HouseholdProfileInputSchema.extend({
  id: z.string().min(1),
  createdAtIso: z.string().min(1),
  updatedAtIso: z.string().min(1),
});
export type HouseholdProfile = z.infer<typeof HouseholdProfileSchema>;

// ---------------------------------------------------------------------------
// Personalized Smog Plan, IAQ Hacks & AI Prompt Telemetry
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Interactive Impact Simulator
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Action Log & Community Impact Aggregation
// ---------------------------------------------------------------------------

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
  profileId: z.string().min(1),
  actionKey: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(160),
  category: ActionCategorySchema,
  pm25DoseSavedUg: z.number().nonnegative().default(0),
  co2eSavedKg: z.number().nonnegative().default(0),
  pm25EmittedSavedMg: z.number().nonnegative().default(0),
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

// ---------------------------------------------------------------------------
// Conversational Smog Copilot
// ---------------------------------------------------------------------------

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

export const ChatRequestSchema = z.object({
  profileId: z.string().min(1),
  message: z.string().trim().min(1).max(2000),
  aqiStandard: AqiStandardSchema.optional(),
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const ChatResponseSchema = z.object({
  userMessage: ChatMessageRecordSchema,
  assistantMessage: ChatMessageRecordSchema,
  suggestedFollowUps: z.array(z.string().min(1)),
  telemetry: PromptTelemetrySchema,
});
export type ChatResponse = z.infer<typeof ChatResponseSchema>;
