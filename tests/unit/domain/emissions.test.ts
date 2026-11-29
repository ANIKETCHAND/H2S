import { describe, expect, it } from "vitest";
import {
  DirectImpactBreakdownSchema,
  IaqHackSchema,
  RoutineStepSchema,
  SustainableAlternativeSchema,
  type AirQualityReport,
  type HouseholdProfileInput,
} from "@/types/contracts";
import {
  anchorPlanNumericsToDomain,
  answerQuestionDeterministically,
  buildDeterministicBaselinePlan,
} from "@/domain";

const DELHI_PROFILE: HouseholdProfileInput = {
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
  commuteKmDaily: 16,
  usesIncense: true,
  usesCandles: false,
  members: [
    { name: "Ananya", ageYears: 4, sensitivity: "infant_child", outdoorHoursDaily: 1.5 },
    { name: "Ramesh", ageYears: 69, sensitivity: "asthma_copd", outdoorHoursDaily: 1 },
  ],
};

const DELHI_SEVERE_AQ: AirQualityReport = {
  city: "New Delhi",
  country: "India",
  lat: 28.6139,
  lon: 77.209,
  observedAtIso: "2026-11-26T08:00:00Z",
  source: "open-meteo",
  standard: "INDIA_CPCB",
  aqi: 418,
  usEpaAqi: 315,
  indiaCpcbAqi: 418,
  category: "Severe",
  dominantPollutant: "pm25",
  pollutants: {
    pm25: 272,
    pm10: 385,
    no2: 92,
    o3: 48,
    so2: 18,
    co: 1900,
  },
  weather: {
    temperatureC: 9.2,
    feelsLikeC: 8.8,
    humidityPct: 78,
    windSpeedKmh: 3.1,
    windDirectionDeg: 315,
    windCompass: "NW",
    pressureHpa: 1018,
    precipitationProbPct: 5,
    uvIndex: 1.2,
    conditionText: "Winter haze",
    weatherSource: "open-meteo",
  },
  inversionRisk: "severe",
  inversionReason: "SEVERE inversion trapping driven by very shallow mixing layer (98 m), near-calm winds (3.1 km/h).",
  bestVentilationWindow: "Seal windows; lowest dip 14:00–16:00 (~185 ug/m3 PM2.5)",
  healthAdvisory: "India CPCB NAQI 418 (Severe). Keep windows sealed and wear N95/KN95 outdoors.",
  hourlyForecast: Array.from({ length: 24 }, (_, hour) => ({
    timestampIso: `2026-11-26T${String(hour).padStart(2, "0")}:00:00Z`,
    hourLabel: `${String(hour).padStart(2, "0")}:00`,
    aqi: hour >= 14 && hour <= 16 ? 340 : 420,
    pm25: hour >= 14 && hour <= 16 ? 185 : 275,
    pm10: 350,
    inversionRisk: hour >= 14 && hour <= 16 ? "high" : "severe",
    windSpeedKmh: hour >= 14 && hour <= 16 ? 8 : 3,
    boundaryLayerHeightM: hour >= 14 && hour <= 16 ? 320 : 95,
    ventilationWindowOpen: false,
  })),
};

const BENGALURU_CLEAN_PROFILE: HouseholdProfileInput = {
  city: "Bengaluru",
  country: "India",
  lat: 12.9716,
  lon: 77.5946,
  homeType: "independent_house",
  ventilationType: "cross_ventilation",
  hasHepaPurifier: true,
  hasCorsiRosenthal: false,
  stoveType: "induction_electric",
  hasExhaustHood: true,
  commuteMode: "work_from_home",
  commuteKmDaily: 0,
  usesIncense: false,
  usesCandles: false,
  members: [{ name: "Kavya", ageYears: 31, sensitivity: "general", outdoorHoursDaily: 2 }],
};

const BENGALURU_GOOD_AQ: AirQualityReport = {
  ...DELHI_SEVERE_AQ,
  city: "Bengaluru",
  lat: 12.9716,
  lon: 77.5946,
  standard: "US_EPA",
  aqi: 58,
  usEpaAqi: 58,
  indiaCpcbAqi: 38,
  category: "Moderate",
  pollutants: { pm25: 13, pm10: 28, no2: 18, o3: 45, so2: 6, co: 450 },
  inversionRisk: "low",
  inversionReason: "Active atmospheric mixing keeps surface trapping low.",
  bestVentilationWindow: "13:00–15:00 (~11 ug/m3 PM2.5, AQI 46)",
  hourlyForecast: Array.from({ length: 24 }, (_, hour) => ({
    timestampIso: `2026-11-26T${String(hour).padStart(2, "0")}:00:00Z`,
    hourLabel: `${String(hour).padStart(2, "0")}:00`,
    aqi: hour >= 13 && hour <= 15 ? 46 : 62,
    pm25: hour >= 13 && hour <= 15 ? 11 : 16,
    pm10: 25,
    inversionRisk: "low",
    windSpeedKmh: 16,
    boundaryLayerHeightM: 900,
    ventilationWindowOpen: hour >= 13 && hour <= 15,
  })),
};

describe("buildDeterministicBaselinePlan", () => {
  it("generates schema-valid emergency plan personalized to Delhi family traits", () => {
    const plan = buildDeterministicBaselinePlan({
      profile: DELHI_PROFILE,
      airQuality: DELHI_SEVERE_AQ,
    });

    expect(plan.alertLevel).toBe("emergency");
    expect(plan.summary).toContain("New Delhi");
    expect(plan.summary).toContain("418");
    expect(plan.summary).toContain("Ananya");
    expect(plan.summary).toContain("Ramesh");

    expect(plan.routineSteps.length).toBeGreaterThanOrEqual(4);
    for (const step of plan.routineSteps) {
      expect(() => RoutineStepSchema.parse(step)).not.toThrow();
    }
    const allActionsText = plan.routineSteps.map((s) => s.action).join(" ");
    expect(allActionsText).toContain("16 km/day");
    expect(allActionsText.toLowerCase()).toContain("incense");

    expect(plan.iaqHacks.length).toBeGreaterThanOrEqual(4);
    for (const hack of plan.iaqHacks) {
      expect(() => IaqHackSchema.parse(hack)).not.toThrow();
    }
    expect(plan.iaqHacks.some((h) => h.id === "diy-corsi-rosenthal-box")).toBe(true);
    expect(plan.iaqHacks.some((h) => h.id === "combustion-free-rituals")).toBe(true);

    expect(plan.sustainableAlternatives.length).toBeGreaterThanOrEqual(3);
    for (const alt of plan.sustainableAlternatives) {
      expect(() => SustainableAlternativeSchema.parse(alt)).not.toThrow();
    }

    expect(() => DirectImpactBreakdownSchema.parse(plan.directImpact)).not.toThrow();
    expect(plan.directImpact.pm25DoseSavedUg).toBeGreaterThan(0);
  });

  it("adapts cleanly for low-smog well-equipped Bengaluru households", () => {
    const plan = buildDeterministicBaselinePlan({
      profile: BENGALURU_CLEAN_PROFILE,
      airQuality: BENGALURU_GOOD_AQ,
    });

    expect(plan.alertLevel).toBe("normal");
    expect(plan.summary).toContain("Bengaluru");
    expect(plan.summary).toContain("13:00–15:00");
    expect(plan.iaqHacks.some((h) => h.id === "bedroom-hepa-clean-room")).toBe(false);
    expect(plan.iaqHacks.some((h) => h.id === "combustion-free-rituals")).toBe(false);
    expect(() => DirectImpactBreakdownSchema.parse(plan.directImpact)).not.toThrow();
  });
});

describe("answerQuestionDeterministically", () => {
  it("answers window, mask, cooking/incense, cigarette/health, and inversion questions with live digests", () => {
    const questions = [
      "Should I open my windows this afternoon?",
      "What mask should I wear on my morning commute?",
      "How does cooking without an exhaust hood or burning incense affect indoor PM2.5?",
      "How many cigarettes per day is this air quality equivalent to?",
      "Why is winter inversion smog so bad and what if 100 neighbors act together?",
      "Give me a quick overview for my family today.",
    ];

    for (const question of questions) {
      const res = answerQuestionDeterministically({
        profile: DELHI_PROFILE,
        airQuality: DELHI_SEVERE_AQ,
        question,
      });

      expect(res.answer.length).toBeGreaterThan(40);
      expect(res.citedMetricDigest).toContain("New Delhi");
      expect(res.citedMetricDigest).toContain("418");
      expect(res.suggestedFollowUps).toHaveLength(3);
    }

    const cigRes = answerQuestionDeterministically({
      profile: DELHI_PROFILE,
      airQuality: DELHI_SEVERE_AQ,
      question: "How many cigarettes is this PM2.5 equivalent to?",
    });
    expect(cigRes.answer.toLowerCase()).toContain("epidemiological");
  });

  it("strips control characters from member names and anchors inflated LLM plan numerics", () => {
    const controlProfile: HouseholdProfileInput = {
      ...DELHI_PROFILE,
      members: [
        {
          name: "Aarav\u0007\u200B\u{E0041}Mehta",
          ageYears: 5,
          sensitivity: "infant_child",
          outdoorHoursDaily: 1,
        },
      ],
    };
    const baseline = buildDeterministicBaselinePlan({
      profile: controlProfile,
      airQuality: DELHI_SEVERE_AQ,
    });
    expect(baseline.summary).toContain("AaravMehta");
    expect(baseline.summary).not.toContain("\u0007");
    expect(baseline.summary).not.toContain("\u{E0041}");

    const inflated = {
      routineSteps: baseline.routineSteps.map((s) => ({
        ...s,
        estimatedPm25ReductionPct: 100,
      })),
      iaqHacks: baseline.iaqHacks.map((h) => ({
        ...h,
        effectivenessPct: 100,
        estimatedCostUsd: 99999,
      })),
      sustainableAlternatives: baseline.sustainableAlternatives.map((a) => ({
        ...a,
        co2eSavedKgPerWeek: 9999,
        pm25SavedMgPerWeek: 999999,
        noxSavedMgPerWeek: 999999,
      })),
    };

    const anchored = anchorPlanNumericsToDomain(inflated, baseline, controlProfile);
    for (let i = 0; i < anchored.routineSteps.length; i += 1) {
      expect(anchored.routineSteps[i]!.estimatedPm25ReductionPct).toBeLessThanOrEqual(
        Math.min(95, baseline.routineSteps[i]!.estimatedPm25ReductionPct + 15)
      );
    }
    for (const hack of anchored.iaqHacks) {
      expect(hack.effectivenessPct).toBeLessThanOrEqual(90);
      expect(hack.estimatedCostUsd).toBeLessThanOrEqual(500);
    }
    const commuteAlt = anchored.sustainableAlternatives.find(
      (a) => a.domain === "commute"
    );
    expect(commuteAlt?.co2eSavedKgPerWeek).toBeLessThan(20);
  });
});
