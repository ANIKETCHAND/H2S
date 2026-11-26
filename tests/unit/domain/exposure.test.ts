import { describe, expect, it } from "vitest";
import {
  ImpactSimulationResultSchema,
  type HouseholdProfileInput,
} from "@/types/contracts";
import {
  CIGARETTE_EQUIVALENT_CAVEAT,
  CIGARETTE_EQUIVALENT_PM25_UG_M3,
  calculateInhaledDoseUg,
  computeCigaretteEquivalent,
  simulateHouseholdImpact,
} from "@/domain";

const BASE_DELHI_PROFILE: HouseholdProfileInput = {
  city: "New Delhi",
  country: "India",
  lat: 28.6139,
  lon: 77.209,
  homeType: "apartment",
  ventilationType: "natural_windows",
  hasHepaPurifier: false,
  hasCorsiRosenthal: false,
  stoveType: "lpg_gas",
  hasExhaustHood: false,
  commuteMode: "two_wheeler",
  commuteKmDaily: 18,
  usesIncense: true,
  usesCandles: true,
  members: [
    { name: "Aarav", ageYears: 6, sensitivity: "infant_child", outdoorHoursDaily: 2 },
    { name: "Dadi", ageYears: 72, sensitivity: "asthma_copd", outdoorHoursDaily: 1 },
    { name: "Meera", ageYears: 36, sensitivity: "general", outdoorHoursDaily: 2.5 },
  ],
};

describe("calculateInhaledDoseUg and Berkeley Earth heuristic", () => {
  it("scales monotonically with EPA minute ventilation rates (rest < light < vigorous)", () => {
    const rest = calculateInhaledDoseUg({
      pm25UgM3: 100,
      durationHours: 2,
      activityLevel: "rest",
      maskType: "none",
      sensitivity: "general",
    });
    const light = calculateInhaledDoseUg({
      pm25UgM3: 100,
      durationHours: 2,
      activityLevel: "light",
      maskType: "none",
      sensitivity: "general",
    });
    const vigorous = calculateInhaledDoseUg({
      pm25UgM3: 100,
      durationHours: 2,
      activityLevel: "vigorous",
      maskType: "none",
      sensitivity: "general",
    });

    expect(rest).toBeCloseTo(96, 1); // 100 * 0.48 m3/hr * 2h
    expect(light).toBeCloseTo(240, 1); // 100 * 1.20 m3/hr * 2h
    expect(vigorous).toBeCloseTo(840, 1); // 100 * 4.20 m3/hr * 2h
    expect(rest).toBeLessThan(light);
    expect(light).toBeLessThan(vigorous);
  });

  it("enforces strict mask filtration monotonicity (none > surgical > n95_kn95)", () => {
    const noneDose = calculateInhaledDoseUg({
      pm25UgM3: 200,
      durationHours: 1,
      activityLevel: "light",
      maskType: "none",
    });
    const surgicalDose = calculateInhaledDoseUg({
      pm25UgM3: 200,
      durationHours: 1,
      activityLevel: "light",
      maskType: "surgical",
    });
    const n95Dose = calculateInhaledDoseUg({
      pm25UgM3: 200,
      durationHours: 1,
      activityLevel: "light",
      maskType: "n95_kn95",
    });

    expect(surgicalDose).toBeCloseTo(noneDose * 0.6, 2);
    expect(n95Dose).toBeCloseTo(noneDose * 0.05, 2);
    expect(noneDose).toBeGreaterThan(surgicalDose);
    expect(surgicalDose).toBeGreaterThan(n95Dose);
  });

  it("applies sensitivity multipliers and provides Berkeley Earth caveat", () => {
    const general = calculateInhaledDoseUg({
      pm25UgM3: 100,
      durationHours: 1,
      sensitivity: "general",
    });
    const asthma = calculateInhaledDoseUg({
      pm25UgM3: 100,
      durationHours: 1,
      sensitivity: "asthma_copd",
    });
    const child = calculateInhaledDoseUg({
      pm25UgM3: 100,
      durationHours: 1,
      sensitivity: "infant_child",
    });

    expect(asthma).toBeGreaterThan(general);
    expect(child).toBeGreaterThan(general);
    expect(CIGARETTE_EQUIVALENT_PM25_UG_M3).toBe(22);
    expect(computeCigaretteEquivalent(44)).toBe(2);
    expect(computeCigaretteEquivalent(0)).toBe(0);
    expect(CIGARETTE_EQUIVALENT_CAVEAT.toLowerCase()).toContain("epidemiological");
    expect(CIGARETTE_EQUIVALENT_CAVEAT.toLowerCase()).toContain("not");
  });
});

describe("simulateHouseholdImpact", () => {
  it("validates strictly against ImpactSimulationResultSchema and scales 100-home metrics", () => {
    const result = simulateHouseholdImpact({
      profile: BASE_DELHI_PROFILE,
      ambientPm25: 220,
      maskType: "n95_kn95",
      enableHepaPurifier: true,
      enableCorsiRosenthal: false,
      sealWindowsDuringPeak: true,
      useExhaustHoodWhenCooking: true,
      eliminateIncenseAndCandles: true,
      shiftCommuteToTransitOrEv: true,
      switchToInductionCooking: true,
      commuteDaysPerWeek: 5,
    });

    expect(() => ImpactSimulationResultSchema.parse(result)).not.toThrow();
    expect(result.indoorPm25MitigatedUgM3).toBeLessThan(result.indoorPm25BaselineUgM3);
    expect(result.indoorReductionPct).toBeGreaterThan(70);
    expect(result.memberExposureBreakdown).toHaveLength(3);
    expect(result.impact.pm25DoseSavedUg).toBeGreaterThan(0);
    expect(result.impact.cigaretteEquivalentReduced).toBeGreaterThan(1);
    expect(result.impact.co2eSavedKg).toBeGreaterThan(0);
    expect(result.impact.community100HomesCo2eKg).toBeCloseTo(
      result.impact.co2eSavedKg * 100,
      1,
    );
    expect(result.impact.community100HomesPm25SavedG).toBeCloseTo(
      (result.impact.pm25EmittedSavedMg * 100) / 1000,
      2,
    );
  });

  it("exhibits monotonic improvement across individual mitigation toggles", () => {
    const baseInput = {
      profile: BASE_DELHI_PROFILE,
      ambientPm25: 180,
      maskType: "none" as const,
      enableHepaPurifier: false,
      enableCorsiRosenthal: false,
      sealWindowsDuringPeak: false,
      useExhaustHoodWhenCooking: false,
      eliminateIncenseAndCandles: false,
      shiftCommuteToTransitOrEv: false,
      switchToInductionCooking: false,
      commuteDaysPerWeek: 5,
    };

    const nothing = simulateHouseholdImpact(baseInput);
    const sealed = simulateHouseholdImpact({ ...baseInput, sealWindowsDuringPeak: true });
    const sealedAndNoIncense = simulateHouseholdImpact({
      ...baseInput,
      sealWindowsDuringPeak: true,
      eliminateIncenseAndCandles: true,
    });
    const withHepa = simulateHouseholdImpact({
      ...baseInput,
      sealWindowsDuringPeak: true,
      eliminateIncenseAndCandles: true,
      enableHepaPurifier: true,
    });
    const withDualFiltration = simulateHouseholdImpact({
      ...baseInput,
      sealWindowsDuringPeak: true,
      eliminateIncenseAndCandles: true,
      enableHepaPurifier: true,
      enableCorsiRosenthal: true,
    });
    const withSurgicalMask = simulateHouseholdImpact({
      ...baseInput,
      maskType: "surgical",
    });
    const withN95Mask = simulateHouseholdImpact({
      ...baseInput,
      maskType: "n95_kn95",
    });

    expect(nothing.impact.pm25DoseSavedUg).toBe(0);
    expect(sealed.indoorPm25MitigatedUgM3).toBeLessThan(nothing.indoorPm25MitigatedUgM3);
    expect(sealedAndNoIncense.indoorPm25MitigatedUgM3).toBeLessThan(
      sealed.indoorPm25MitigatedUgM3,
    );
    expect(withHepa.indoorPm25MitigatedUgM3).toBeLessThan(
      sealedAndNoIncense.indoorPm25MitigatedUgM3,
    );
    expect(withDualFiltration.indoorPm25MitigatedUgM3).toBeLessThan(
      withHepa.indoorPm25MitigatedUgM3,
    );
    expect(withSurgicalMask.impact.pm25DoseSavedUg).toBeGreaterThan(0);
    expect(withN95Mask.impact.pm25DoseSavedUg).toBeGreaterThan(
      withSurgicalMask.impact.pm25DoseSavedUg,
    );
  });

  it("maintains zero-NaN and non-negative invariants on edge inputs and already-equipped homes", () => {
    const equippedProfile: HouseholdProfileInput = {
      ...BASE_DELHI_PROFILE,
      ventilationType: "central_hvac_filtered",
      hasHepaPurifier: true,
      hasCorsiRosenthal: true,
      stoveType: "induction_electric",
      hasExhaustHood: true,
      commuteMode: "work_from_home",
      commuteKmDaily: 0,
      usesIncense: false,
      usesCandles: false,
    };

    const zeroAmbient = simulateHouseholdImpact({
      profile: equippedProfile,
      ambientPm25: 0,
      maskType: "none",
      enableHepaPurifier: false,
      enableCorsiRosenthal: false,
      sealWindowsDuringPeak: false,
      useExhaustHoodWhenCooking: false,
      eliminateIncenseAndCandles: false,
      shiftCommuteToTransitOrEv: true,
      switchToInductionCooking: true,
    });

    expect(() => ImpactSimulationResultSchema.parse(zeroAmbient)).not.toThrow();
    expect(zeroAmbient.indoorReductionPct).toBeGreaterThanOrEqual(0);
    expect(zeroAmbient.impact.pm25DoseSavedUg).toBeGreaterThanOrEqual(0);
    expect(zeroAmbient.impact.co2eSavedKg).toBe(0);

    const maxAmbient = simulateHouseholdImpact({
      profile: BASE_DELHI_PROFILE,
      ambientPm25: 1500,
      maskType: "n95_kn95",
      enableCorsiRosenthal: true,
    });
    expect(() => ImpactSimulationResultSchema.parse(maxAmbient)).not.toThrow();
    expect(Number.isFinite(maxAmbient.impact.pm25DoseSavedUg)).toBe(true);
  });
});
