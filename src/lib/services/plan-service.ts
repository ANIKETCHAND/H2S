import crypto from "node:crypto";
import { getProfileById, saveRoutinePlan } from "@/db/repositories";
import {
  anchorPlanNumericsToDomain,
  buildDeterministicBaselinePlan,
} from "@/domain";
import { NotFoundError } from "@/errors";
import { resolveProfileOrViewedAirQuality } from "@/lib/services/air-quality";
import {
  generatePlanWithGemini,
  type GenAiGenerateContentClient,
} from "@/lib/services/gemini";
import {
  GeneratedSmogPlanSchema,
  type AirQualityReport,
  type AqiStandard,
  type GeneratedSmogPlan,
} from "@/types/contracts";

export interface GenerateRoutineParams {
  profileId: string;
  standard?: AqiStandard;
  city?: string;
  lat?: number;
  lon?: number;
  genAiClient?: GenAiGenerateContentClient;
}

export async function generateAndSaveSmogPlan(
  params: GenerateRoutineParams
): Promise<{ plan: GeneratedSmogPlan; airQuality: AirQualityReport }> {
  const profile = await getProfileById(params.profileId);
  if (!profile) {
    throw new NotFoundError(`Household profile "${params.profileId}" was not found.`);
  }

  const airQuality = await resolveProfileOrViewedAirQuality({
    profile,
    standard: params.standard,
    city: params.city,
    lat: params.lat,
    lon: params.lon,
  });

  const baselinePlan = buildDeterministicBaselinePlan({
    profile,
    airQuality,
  });

  const { payload, telemetry } = await generatePlanWithGemini({
    profile,
    airQuality,
    baselinePlan,
    genAiClient: params.genAiClient,
  });

  const anchoredPayload = anchorPlanNumericsToDomain(payload, baselinePlan, profile);

  const plan = GeneratedSmogPlanSchema.parse({
    id: `plan-${crypto.randomUUID()}`,
    profileId: profile.id,
    generatedAtIso: new Date().toISOString(),
    city: airQuality.city,
    aqi: airQuality.aqi,
    aqiStandard: airQuality.standard,
    summary: anchoredPayload.summary,
    alertLevel: anchoredPayload.alertLevel,
    routineSteps: anchoredPayload.routineSteps,
    iaqHacks: anchoredPayload.iaqHacks,
    sustainableAlternatives: anchoredPayload.sustainableAlternatives,
    directImpact: baselinePlan.directImpact,
    telemetry,
  });

  await saveRoutinePlan(plan);

  return { plan, airQuality };
}
