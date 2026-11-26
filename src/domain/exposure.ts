import type {
  DirectImpactBreakdown,
  HouseholdMember,
  HouseholdProfileInput,
  ImpactSimulationInput,
  ImpactSimulationResult,
  MaskType,
  MemberExposureBreakdown,
  MemberSensitivity,
} from "@/types/contracts";
import { ImpactSimulationInputSchema } from "@/types/contracts";
import {
  BASE_VENTILATION_IO_RATIO,
  CIGARETTE_EQUIVALENT_CAVEAT,
  CIGARETTE_EQUIVALENT_PM25_UG_M3,
  COMMUTE_EMISSION_FACTORS,
  DEFAULT_OUTDOOR_HOURS_BY_SENSITIVITY,
  INDOOR_COMBUSTION_WEEKLY_FACTORS,
  INDOOR_IO_RATIOS,
  INDOOR_SOURCE_PM25_UG_M3,
  MASK_FILTRATION_EFFICIENCY,
  SENSITIVITY_DOSE_MULTIPLIERS,
  STOVE_WEEKLY_EMISSION_FACTORS,
  VENTILATION_L_PER_MIN,
  type ActivityLevel,
} from "./constants";

export { CIGARETTE_EQUIVALENT_PM25_UG_M3, CIGARETTE_EQUIVALENT_CAVEAT };

export interface InhaledDoseInput {
  pm25UgM3: number;
  durationHours: number;
  activityLevel?: ActivityLevel;
  maskType?: MaskType;
  sensitivity?: MemberSensitivity;
}

function clampNonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(clampNonNegative(value) * factor) / factor;
}

function minuteVentilationM3PerHour(activityLevel: ActivityLevel): number {
  return (VENTILATION_L_PER_MIN[activityLevel] * 60) / 1000;
}

/**
 * Calculates PM2.5 inhaled mass (ug) using EPA Exposure Factors Handbook minute ventilation rates,
 * mask particulate filtration efficiency, and sensitivity-adjusted uptake factor.
 */
export function calculateInhaledDoseUg(input: InhaledDoseInput): number {
  const pm25 = clampNonNegative(input.pm25UgM3);
  const hours = clampNonNegative(input.durationHours);
  const activity = input.activityLevel ?? "light";
  const mask = input.maskType ?? "none";
  const sensitivity = input.sensitivity ?? "general";

  const ventilationRateM3Hr = minuteVentilationM3PerHour(activity);
  const penetration = 1 - MASK_FILTRATION_EFFICIENCY[mask];
  const sensitivityMultiplier = SENSITIVITY_DOSE_MULTIPLIERS[sensitivity];

  return roundTo(pm25 * ventilationRateM3Hr * hours * penetration * sensitivityMultiplier, 2);
}

/**
 * Converts a 24-hour average PM2.5 exposure (ug/m3) into Berkeley Earth cigarette-equivalents per day.
 * Heuristic mortality risk equivalence only; see CIGARETTE_EQUIVALENT_CAVEAT.
 */
export function computeCigaretteEquivalent(pm25UgM3: number): number {
  return roundTo(clampNonNegative(pm25UgM3) / CIGARETTE_EQUIVALENT_PM25_UG_M3, 2);
}

function computeIndoorPm25Config(params: {
  ambientPm25: number;
  ventilationType: HouseholdProfileInput["ventilationType"];
  sealedOverride: boolean;
  hasHepa: boolean;
  hasCorsiRosenthal: boolean;
  stoveType: HouseholdProfileInput["stoveType"];
  hasExhaustHood: boolean;
  usesIncense: boolean;
  usesCandles: boolean;
}): number {
  let ioRatio = BASE_VENTILATION_IO_RATIO[params.ventilationType];
  if (params.sealedOverride) {
    ioRatio = Math.min(ioRatio, INDOOR_IO_RATIOS.sealed);
  }
  if (params.hasHepa && params.hasCorsiRosenthal) {
    ioRatio = Math.min(ioRatio, INDOOR_IO_RATIOS.dualHepaAndCorsiRosenthal);
  } else if (params.hasHepa || params.hasCorsiRosenthal) {
    ioRatio = Math.min(ioRatio, INDOOR_IO_RATIOS.hepaOrCorsiRosenthal);
  }

  let cookingAddition = 0;
  if (params.stoveType === "biomass_solid_fuel") {
    cookingAddition = params.hasExhaustHood
      ? INDOOR_SOURCE_PM25_UG_M3.cookingBiomassWithHood
      : INDOOR_SOURCE_PM25_UG_M3.cookingBiomassWithoutHood;
  } else if (params.stoveType === "induction_electric") {
    cookingAddition = params.hasExhaustHood
      ? INDOOR_SOURCE_PM25_UG_M3.cookingElectricWithHood
      : INDOOR_SOURCE_PM25_UG_M3.cookingElectricWithoutHood;
  } else {
    cookingAddition = params.hasExhaustHood
      ? INDOOR_SOURCE_PM25_UG_M3.cookingGasWithHood
      : INDOOR_SOURCE_PM25_UG_M3.cookingGasWithoutHood;
  }

  const incenseAddition = params.usesIncense ? INDOOR_SOURCE_PM25_UG_M3.incense : 0;
  const candleAddition = params.usesCandles ? INDOOR_SOURCE_PM25_UG_M3.candles : 0;

  let sourceCaptureFactor = 1.0;
  if (params.hasHepa && params.hasCorsiRosenthal) {
    sourceCaptureFactor = 0.2;
  } else if (params.hasHepa || params.hasCorsiRosenthal) {
    sourceCaptureFactor = 0.35;
  }

  const infiltrated = clampNonNegative(params.ambientPm25) * ioRatio;
  const internalSources = (cookingAddition + incenseAddition + candleAddition) * sourceCaptureFactor;
  return roundTo(infiltrated + internalSources, 2);
}

function resolveMemberHours(
  member: HouseholdMember,
  profile: HouseholdProfileInput,
): {
  outdoorLightHours: number;
  outdoorVigorousHours: number;
  indoorRestHours: number;
  indoorLightHours: number;
} {
  let defaultOutdoor = DEFAULT_OUTDOOR_HOURS_BY_SENSITIVITY[member.sensitivity];
  if (member.sensitivity === "general" && profile.commuteMode === "walk_cycle") {
    defaultOutdoor = Math.min(6, defaultOutdoor + profile.commuteKmDaily / 10);
  }
  const rawOutdoor = member.outdoorHoursDaily ?? defaultOutdoor;
  const outdoorHours = Math.min(24, Math.max(0, Number.isFinite(rawOutdoor) ? rawOutdoor : 0));

  let outdoorVigorousHours = 0;
  if (member.sensitivity === "outdoor_worker") {
    outdoorVigorousHours = Math.min(outdoorHours, 1.5);
  } else if (profile.commuteMode === "walk_cycle" && profile.commuteKmDaily > 0) {
    outdoorVigorousHours = Math.min(outdoorHours, Math.min(1.5, profile.commuteKmDaily / 12));
  }
  const outdoorLightHours = Math.max(0, outdoorHours - outdoorVigorousHours);

  const indoorHours = Math.max(0, 24 - outdoorHours);
  const indoorRestHours = Math.min(14, indoorHours * 0.72);
  const indoorLightHours = Math.max(0, indoorHours - indoorRestHours);

  return { outdoorLightHours, outdoorVigorousHours, indoorRestHours, indoorLightHours };
}

function computeMemberDailyVolumeM3(
  hours: ReturnType<typeof resolveMemberHours>,
  sensitivity: MemberSensitivity,
): number {
  const multiplier = SENSITIVITY_DOSE_MULTIPLIERS[sensitivity];
  const vol =
    (hours.indoorRestHours * minuteVentilationM3PerHour("rest") +
      hours.indoorLightHours * minuteVentilationM3PerHour("light") +
      hours.outdoorLightHours * minuteVentilationM3PerHour("light") +
      hours.outdoorVigorousHours * minuteVentilationM3PerHour("vigorous")) *
    multiplier;
  return Math.max(0.01, vol);
}

function computeMemberDailyDoseUg(params: {
  member: HouseholdMember;
  profile: HouseholdProfileInput;
  indoorPm25: number;
  outdoorPm25: number;
  maskType: MaskType;
}): { doseUg: number; effectiveDailyVolumeM3: number } {
  const hours = resolveMemberHours(params.member, params.profile);
  const indoorRestDose = calculateInhaledDoseUg({
    pm25UgM3: params.indoorPm25,
    durationHours: hours.indoorRestHours,
    activityLevel: "rest",
    maskType: "none",
    sensitivity: params.member.sensitivity,
  });
  const indoorLightDose = calculateInhaledDoseUg({
    pm25UgM3: params.indoorPm25,
    durationHours: hours.indoorLightHours,
    activityLevel: "light",
    maskType: "none",
    sensitivity: params.member.sensitivity,
  });
  const outdoorLightDose = calculateInhaledDoseUg({
    pm25UgM3: params.outdoorPm25,
    durationHours: hours.outdoorLightHours,
    activityLevel: "light",
    maskType: params.maskType,
    sensitivity: params.member.sensitivity,
  });
  const outdoorVigorousDose = calculateInhaledDoseUg({
    pm25UgM3: params.outdoorPm25,
    durationHours: hours.outdoorVigorousHours,
    activityLevel: "vigorous",
    maskType: params.maskType,
    sensitivity: params.member.sensitivity,
  });

  return {
    doseUg: roundTo(indoorRestDose + indoorLightDose + outdoorLightDose + outdoorVigorousDose, 2),
    effectiveDailyVolumeM3: computeMemberDailyVolumeM3(hours, params.member.sensitivity),
  };
}

/**
 * Simulates baseline vs. mitigated indoor PM2.5, per-member 24h inhaled PM2.5 dose,
 * Berkeley Earth cigarette-equivalent reduction, weekly CO2e/PM2.5/NOx savings,
 * and 100-home neighborhood scaling.
 */
export function simulateHouseholdImpact(input: ImpactSimulationInput): ImpactSimulationResult {
  const parsed = ImpactSimulationInputSchema.parse(input);
  const { profile } = parsed;
  const ambientPm25 = clampNonNegative(parsed.ambientPm25);

  const indoorPm25BaselineUgM3 = computeIndoorPm25Config({
    ambientPm25,
    ventilationType: profile.ventilationType,
    sealedOverride: false,
    hasHepa: profile.hasHepaPurifier,
    hasCorsiRosenthal: profile.hasCorsiRosenthal,
    stoveType: profile.stoveType,
    hasExhaustHood: profile.hasExhaustHood,
    usesIncense: profile.usesIncense,
    usesCandles: profile.usesCandles,
  });

  const effectiveHepa = profile.hasHepaPurifier || parsed.enableHepaPurifier;
  const effectiveCorsi = profile.hasCorsiRosenthal || parsed.enableCorsiRosenthal;
  const effectiveExhaustHood = profile.hasExhaustHood || parsed.useExhaustHoodWhenCooking;
  const effectiveStove = parsed.switchToInductionCooking
    ? "induction_electric"
    : profile.stoveType;
  const effectiveIncense = profile.usesIncense && !parsed.eliminateIncenseAndCandles;
  const effectiveCandles = profile.usesCandles && !parsed.eliminateIncenseAndCandles;

  const rawMitigatedIndoor = computeIndoorPm25Config({
    ambientPm25,
    ventilationType: profile.ventilationType,
    sealedOverride: parsed.sealWindowsDuringPeak,
    hasHepa: effectiveHepa,
    hasCorsiRosenthal: effectiveCorsi,
    stoveType: effectiveStove,
    hasExhaustHood: effectiveExhaustHood,
    usesIncense: effectiveIncense,
    usesCandles: effectiveCandles,
  });

  const indoorPm25MitigatedUgM3 = Math.min(indoorPm25BaselineUgM3, rawMitigatedIndoor);

  const indoorReductionPct =
    indoorPm25BaselineUgM3 > 0
      ? Math.min(
          100,
          Math.max(
            0,
            roundTo(
              ((indoorPm25BaselineUgM3 - indoorPm25MitigatedUgM3) / indoorPm25BaselineUgM3) * 100,
              1,
            ),
          ),
        )
      : 0;

  let pm25InhaledBaselineUg = 0;
  let pm25InhaledMitigatedUg = 0;
  let totalDailyVolumeM3 = 0;
  const memberExposureBreakdown: MemberExposureBreakdown[] = [];

  for (const member of profile.members) {
    const baselineMember = computeMemberDailyDoseUg({
      member,
      profile,
      indoorPm25: indoorPm25BaselineUgM3,
      outdoorPm25: ambientPm25,
      maskType: "none",
    });
    const mitigatedMember = computeMemberDailyDoseUg({
      member,
      profile,
      indoorPm25: indoorPm25MitigatedUgM3,
      outdoorPm25: ambientPm25,
      maskType: parsed.maskType,
    });

    const mitigatedClamped = Math.min(baselineMember.doseUg, mitigatedMember.doseUg);
    const saved = roundTo(Math.max(0, baselineMember.doseUg - mitigatedClamped), 2);

    pm25InhaledBaselineUg += baselineMember.doseUg;
    pm25InhaledMitigatedUg += mitigatedClamped;
    totalDailyVolumeM3 += baselineMember.effectiveDailyVolumeM3;

    memberExposureBreakdown.push({
      memberName: member.name,
      sensitivity: member.sensitivity,
      baselineDoseUg: baselineMember.doseUg,
      mitigatedDoseUg: mitigatedClamped,
      doseSavedUg: saved,
    });
  }

  pm25InhaledBaselineUg = roundTo(pm25InhaledBaselineUg, 2);
  pm25InhaledMitigatedUg = roundTo(Math.min(pm25InhaledBaselineUg, pm25InhaledMitigatedUg), 2);
  const pm25DoseSavedUg = roundTo(
    Math.max(0, pm25InhaledBaselineUg - pm25InhaledMitigatedUg),
    2,
  );

  const effectiveConcentrationReductionUgM3 =
    totalDailyVolumeM3 > 0 ? pm25DoseSavedUg / totalDailyVolumeM3 : 0;
  const cigaretteEquivalentReduced = computeCigaretteEquivalent(
    effectiveConcentrationReductionUgM3,
  );

  // Weekly emissions saved (CO2e kg, PM2.5 emitted mg, NOx mg)
  let co2eSavedKg = 0;
  let pm25EmittedSavedMg = 0;
  let noxSavedMg = 0;

  if (parsed.shiftCommuteToTransitOrEv && profile.commuteKmDaily > 0) {
    const weeklyKm = clampNonNegative(profile.commuteKmDaily) * parsed.commuteDaysPerWeek;
    const currentFactor = COMMUTE_EMISSION_FACTORS[profile.commuteMode];
    const targetFactor = COMMUTE_EMISSION_FACTORS.public_transit;

    co2eSavedKg += Math.max(0, currentFactor.co2eKgPerKm - targetFactor.co2eKgPerKm) * weeklyKm;
    pm25EmittedSavedMg +=
      Math.max(0, currentFactor.pm25MgPerKm - targetFactor.pm25MgPerKm) * weeklyKm;
    noxSavedMg += Math.max(0, currentFactor.noxMgPerKm - targetFactor.noxMgPerKm) * weeklyKm;
  }

  if (parsed.switchToInductionCooking && profile.stoveType !== "induction_electric") {
    const currentStove = STOVE_WEEKLY_EMISSION_FACTORS[profile.stoveType];
    const inductionStove = STOVE_WEEKLY_EMISSION_FACTORS.induction_electric;

    co2eSavedKg += Math.max(0, currentStove.co2eKgPerWeek - inductionStove.co2eKgPerWeek);
    pm25EmittedSavedMg += Math.max(0, currentStove.pm25MgPerWeek - inductionStove.pm25MgPerWeek);
    noxSavedMg += Math.max(0, currentStove.noxMgPerWeek - inductionStove.noxMgPerWeek);
  }

  if (parsed.eliminateIncenseAndCandles) {
    if (profile.usesIncense) {
      co2eSavedKg += INDOOR_COMBUSTION_WEEKLY_FACTORS.incense.co2eKgPerWeek;
      pm25EmittedSavedMg += INDOOR_COMBUSTION_WEEKLY_FACTORS.incense.pm25MgPerWeek;
      noxSavedMg += INDOOR_COMBUSTION_WEEKLY_FACTORS.incense.noxMgPerWeek;
    }
    if (profile.usesCandles) {
      co2eSavedKg += INDOOR_COMBUSTION_WEEKLY_FACTORS.candles.co2eKgPerWeek;
      pm25EmittedSavedMg += INDOOR_COMBUSTION_WEEKLY_FACTORS.candles.pm25MgPerWeek;
      noxSavedMg += INDOOR_COMBUSTION_WEEKLY_FACTORS.candles.noxMgPerWeek;
    }
  }

  const roundedCo2eSavedKg = roundTo(co2eSavedKg, 2);
  const roundedPm25EmittedSavedMg = roundTo(pm25EmittedSavedMg, 1);
  const roundedNoxSavedMg = roundTo(noxSavedMg, 1);

  const impact: DirectImpactBreakdown = {
    pm25InhaledBaselineUg,
    pm25InhaledMitigatedUg,
    pm25DoseSavedUg,
    cigaretteEquivalentReduced,
    co2eSavedKg: roundedCo2eSavedKg,
    pm25EmittedSavedMg: roundedPm25EmittedSavedMg,
    noxSavedMg: roundedNoxSavedMg,
    community100HomesCo2eKg: roundTo(roundedCo2eSavedKg * 100, 1),
    community100HomesPm25SavedG: roundTo((roundedPm25EmittedSavedMg * 100) / 1000, 2),
  };

  return {
    indoorPm25BaselineUgM3,
    indoorPm25MitigatedUgM3,
    indoorReductionPct,
    impact,
    memberExposureBreakdown,
  };
}
