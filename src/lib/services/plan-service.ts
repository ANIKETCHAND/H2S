import crypto from "node:crypto";
import { getProfileById, saveRoutinePlan } from "@/db/repositories";
import { buildDeterministicBaselinePlan } from "@/domain";
import { NotFoundError } from "@/lib/security/sanitize";
import { getAirQualityReport } from "@/lib/services/air-quality";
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

  const effectiveStandard: AqiStandard =
    params.standard ?? profile.aqiStandard ?? "US_EPA";

  const airQuality =
    params.city || (params.lat !== undefined && params.lon !== undefined)
      ? await getAirQualityReport({
          city: params.city,
          lat: params.lat,
          lon: params.lon,
          standard: effectiveStandard,
        })
      : await getAirQualityReport({
          lat: profile.lat,
          lon: profile.lon,
          cityLabel: profile.city,
          countryLabel: profile.country,
          standard: effectiveStandard,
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

  const plan = GeneratedSmogPlanSchema.parse({
    id: `plan-${crypto.randomUUID()}`,
    profileId: profile.id,
    generatedAtIso: new Date().toISOString(),
    city: airQuality.city,
    aqi: airQuality.aqi,
    aqiStandard: airQuality.standard,
    summary: payload.summary,
    alertLevel: payload.alertLevel,
    routineSteps: payload.routineSteps,
    iaqHacks: payload.iaqHacks,
    sustainableAlternatives: payload.sustainableAlternatives,
    directImpact: baselinePlan.directImpact,
    telemetry,
  });

  await saveRoutinePlan(plan);

  return { plan, airQuality };
}
