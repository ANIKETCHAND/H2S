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
import { clampNonNegative, roundNonNegative } from "@/utils/math";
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

/**
 * Daily resting PM2.5 mass (ug) corresponding to 1 cigarette-equivalent per day
 * (Berkeley Earth 22 ug/m3 over 24h at EPA resting minute ventilation 8 L/min = 11.52 m3/day).
 */
export const DAILY_DOSE_UG_PER_CIGARETTE =
  CIGARETTE_EQUIVALENT_PM25_UG_M3 * ((VENTILATION_L_PER_MIN.rest * 60 * 24) / 1000);

function minuteVentilationM3PerHour(activityLevel: ActivityLevel): number {
  return (VENTILATION_L_PER_MIN[activityLevel] * 60) / 1000;
}

/**
 * Computes weekly emission savings for shifting a household commute to public transit.
 */
export function computeCommuteWeeklySavings(
  commuteMode: HouseholdProfileInput["commuteMode"],
  commuteKmDaily: number,
  commuteDaysPerWeek = 5
): { co2eKg: number; pm25Mg: number; noxMg: number } {
  const weeklyKm = clampNonNegative(commuteKmDaily) * clampNonNegative(commuteDaysPerWeek);
  if (weeklyKm === 0) {
    return { co2eKg: 0, pm25Mg: 0, noxMg: 0 };
  }
  const current = COMMUTE_EMISSION_FACTORS[commuteMode];
  const transit = COMMUTE_EMISSION_FACTORS.public_transit;
  return {
    co2eKg: roundNonNegative(Math.max(0, current.co2eKgPerKm - transit.co2eKgPerKm) * weeklyKm, 2),
    pm25Mg: roundNonNegative(Math.max(0, current.pm25MgPerKm - transit.pm25MgPerKm) * weeklyKm, 1),
    noxMg: roundNonNegative(Math.max(0, current.noxMgPerKm - transit.noxMgPerKm) * weeklyKm, 1),
  };
}

/**
 * Computes weekly emission savings for transitioning a stove to electric induction.
 */
export function computeStoveWeeklySavings(
  stoveType: HouseholdProfileInput["stoveType"]
): { co2eKg: number; pm25Mg: number; noxMg: number } {
  if (stoveType === "induction_electric") {
    return { co2eKg: 0, pm25Mg: 0, noxMg: 0 };
  }
  const current = STOVE_WEEKLY_EMISSION_FACTORS[stoveType];
  const induction = STOVE_WEEKLY_EMISSION_FACTORS.induction_electric;
  return {
    co2eKg: roundNonNegative(Math.max(0, current.co2eKgPerWeek - induction.co2eKgPerWeek), 2),
    pm25Mg: roundNonNegative(Math.max(0, current.pm25MgPerWeek - induction.pm25MgPerWeek), 1),
    noxMg: roundNonNegative(Math.max(0, current.noxMgPerWeek - induction.noxMgPerWeek), 1),
  };
}

/**
 * Computes weekly emission savings for eliminating indoor incense and candle combustion.
 */
export function computeIndoorCombustionWeeklySavings(
  usesIncense: boolean,
  usesCandles: boolean
): { co2eKg: number; pm25Mg: number; noxMg: number } {
  const co2e =
    (usesIncense ? INDOOR_COMBUSTION_WEEKLY_FACTORS.incense.co2eKgPerWeek : 0) +
    (usesCandles ? INDOOR_COMBUSTION_WEEKLY_FACTORS.candles.co2eKgPerWeek : 0);
  const pm25 =
    (usesIncense ? INDOOR_COMBUSTION_WEEKLY_FACTORS.incense.pm25MgPerWeek : 0) +
    (usesCandles ? INDOOR_COMBUSTION_WEEKLY_FACTORS.candles.pm25MgPerWeek : 0);
  const nox =
    (usesIncense ? INDOOR_COMBUSTION_WEEKLY_FACTORS.incense.noxMgPerWeek : 0) +
    (usesCandles ? INDOOR_COMBUSTION_WEEKLY_FACTORS.candles.noxMgPerWeek : 0);
  return {
    co2eKg: roundNonNegative(co2e, 2),
    pm25Mg: roundNonNegative(pm25, 1),
    noxMg: roundNonNegative(nox, 1),
  };
}

/**
 * Converts a total avoided PM2.5 inhaled mass (ug) into resting daily cigarette-equivalents avoided.
 */
export function computeDoseCigaretteEquivalents(doseUg: number): number {
  return roundNonNegative(clampNonNegative(doseUg) / DAILY_DOSE_UG_PER_CIGARETTE, 2);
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

  return roundNonNegative(pm25 * ventilationRateM3Hr * hours * penetration * sensitivityMultiplier, 2);
}

/**
 * Converts a 24-hour average PM2.5 exposure (ug/m3) into Berkeley Earth cigarette-equivalents per day.
 * Heuristic mortality risk equivalence only; see CIGARETTE_EQUIVALENT_CAVEAT.
 */
export function computeCigaretteEquivalent(pm25UgM3: number): number {
  return roundNonNegative(clampNonNegative(pm25UgM3) / CIGARETTE_EQUIVALENT_PM25_UG_M3, 2);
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
  return roundNonNegative(infiltrated + internalSources, 2);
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
    doseUg: roundNonNegative(
      indoorRestDose + indoorLightDose + outdoorLightDose + outdoorVigorousDose,
      2
    ),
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
            roundNonNegative(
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
    const saved = roundNonNegative(Math.max(0, baselineMember.doseUg - mitigatedClamped), 2);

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

  pm25InhaledBaselineUg = roundNonNegative(pm25InhaledBaselineUg, 2);
  pm25InhaledMitigatedUg = roundNonNegative(
    Math.min(pm25InhaledBaselineUg, pm25InhaledMitigatedUg),
    2
  );
  const pm25DoseSavedUg = roundNonNegative(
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
    const commuteSavings = computeCommuteWeeklySavings(
      profile.commuteMode,
      profile.commuteKmDaily,
      parsed.commuteDaysPerWeek
    );
    co2eSavedKg += commuteSavings.co2eKg;
    pm25EmittedSavedMg += commuteSavings.pm25Mg;
    noxSavedMg += commuteSavings.noxMg;
  }

  if (parsed.switchToInductionCooking && profile.stoveType !== "induction_electric") {
    const stoveSavings = computeStoveWeeklySavings(profile.stoveType);
    co2eSavedKg += stoveSavings.co2eKg;
    pm25EmittedSavedMg += stoveSavings.pm25Mg;
    noxSavedMg += stoveSavings.noxMg;
  }

  if (parsed.eliminateIncenseAndCandles) {
    const indoorSavings = computeIndoorCombustionWeeklySavings(
      profile.usesIncense,
      profile.usesCandles
    );
    co2eSavedKg += indoorSavings.co2eKg;
    pm25EmittedSavedMg += indoorSavings.pm25Mg;
    noxSavedMg += indoorSavings.noxMg;
  }

  const roundedCo2eSavedKg = roundNonNegative(co2eSavedKg, 2);
  const roundedPm25EmittedSavedMg = roundNonNegative(pm25EmittedSavedMg, 1);
  const roundedNoxSavedMg = roundNonNegative(noxSavedMg, 1);

  const impact: DirectImpactBreakdown = {
    pm25InhaledBaselineUg,
    pm25InhaledMitigatedUg,
    pm25DoseSavedUg,
    cigaretteEquivalentReduced,
    co2eSavedKg: roundedCo2eSavedKg,
    pm25EmittedSavedMg: roundedPm25EmittedSavedMg,
    noxSavedMg: roundedNoxSavedMg,
    community100HomesCo2eKg: roundNonNegative(roundedCo2eSavedKg * 100, 1),
    community100HomesPm25SavedG: roundNonNegative((roundedPm25EmittedSavedMg * 100) / 1000, 2),
  };

  return {
    indoorPm25BaselineUgM3,
    indoorPm25MitigatedUgM3,
    indoorReductionPct,
    impact,
    memberExposureBreakdown,
  };
}
