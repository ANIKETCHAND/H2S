import { describe, expect, it } from "vitest";
import type {
  AirQualityReport,
  DailyForecastPoint,
  GeneratedSmogPlan,
  HouseholdProfile,
} from "@/types/contracts";
import { buildCommunityBulletin } from "@/utils/bulletin";
import { extractHourOfDay, formatHourLabel, formatObservedTime } from "@/utils/date";
import { getErrorMessage } from "@/utils/error";
import {
  buildBlankProfileDraft,
  formatCountLabel,
  formatNumber,
  getStandardFormalLabel,
  getStandardLabel,
  profileToProfileInput,
} from "@/utils/format";
import {
  buildPollutantReadings,
  computeActivitySafetyMatrix,
  computeDailyHealthOutlook,
  formatCloudCeiling,
  formatDurationHoursMinutes,
  formatPressureTendency,
  getAiModeBadge,
  getAqiScaleBands,
  getAqiVisualMeta,
  getHealthCardVisualMeta,
  getInversionMeta,
  getSourceLabel,
  getWeatherSourceBadge,
  resolveAtmosphereToneFromReport,
} from "@/utils/presentation";

const SAMPLE_REPORT: AirQualityReport = {
  city: "New Delhi",
  country: "India",
  lat: 28.6139,
  lon: 77.209,
  observedAtIso: "2026-11-26T08:00:00Z",
  source: "open-meteo",
  standard: "INDIA_CPCB",
  aqi: 320,
  usEpaAqi: 218,
  indiaCpcbAqi: 320,
  category: "Very Poor",
  dominantPollutant: "pm25",
  pollutants: {
    pm25: 145,
    pm10: 240,
    no2: 72,
    o3: 38,
    so2: 19,
    co: 1850,
    dust: 42,
    aerosolOpticalDepth: 0.85,
  },
  weather: {
    temperatureC: 11.5,
    feelsLikeC: 10.8,
    humidityPct: 76,
    windSpeedKmh: 4.5,
    windDirectionDeg: 310,
    windCompass: "NW",
    pressureHpa: 1018,
    pressureTendency: "rising",
    precipitationProbPct: 10,
    uvIndex: 2.1,
    conditionText: "Winter haze",
    weatherSource: "open-meteo",
  },
  inversionRisk: "severe",
  inversionReason: "Shallow nocturnal boundary layer with calm winds.",
  bestVentilationWindow: "13:00–15:00 (~95 ug/m3 PM2.5)",
  healthAdvisory: "Keep windows closed and run HEPA filtration.",
  hourlyForecast: [
    {
      timestampIso: "2026-11-26T08:00:00Z",
      hourLabel: "08:00",
      aqi: 320,
      pm25: 145,
      pm10: 240,
      inversionRisk: "severe",
      windSpeedKmh: 4.5,
      boundaryLayerHeightM: 140,
      ventilationWindowOpen: false,
      isDay: true,
    },
    {
      timestampIso: "2026-11-26T14:00:00Z",
      hourLabel: "14:00",
      aqi: 48,
      pm25: 10,
      pm10: 22,
      inversionRisk: "low",
      windSpeedKmh: 14.0,
      boundaryLayerHeightM: 920,
      ventilationWindowOpen: true,
      isDay: true,
    },
  ],
};

const SAMPLE_PROFILE: HouseholdProfile = {
  id: "profile-1",
  city: "New Delhi",
  country: "India",
  lat: 28.6139,
  lon: 77.209,
  homeType: "apartment",
  ventilationType: "natural_windows",
  hasHepaPurifier: false,
  hasCorsiRosenthal: true,
  stoveType: "lpg_gas",
  hasExhaustHood: true,
  commuteMode: "car_petrol_diesel",
  commuteKmDaily: 20,
  usesIncense: true,
  usesCandles: false,
  aqiStandard: "INDIA_CPCB",
  members: [
    {
      id: "m1",
      name: "Aarav",
      ageYears: 7,
      sensitivity: "infant_child",
      outdoorHoursDaily: 1,
    },
  ],
  createdAtIso: "2026-01-01T00:00:00Z",
  updatedAtIso: "2026-01-01T00:00:00Z",
};

describe("utils presentation, formatting, date, error, and bulletin helpers", () => {
  it("builds pollutant readings including CO mg/m3 conversion, Dust, and AOD", () => {
    const cards = buildPollutantReadings(SAMPLE_REPORT.pollutants, "INDIA_CPCB", "pm25");
    expect(cards).toHaveLength(8);
    expect(cards[0]?.key).toBe("pm25");
    expect(cards[0]?.isDominant).toBe(true);
    expect(cards.find((c) => c.key === "co")?.valueDisplay).toBe("1850");
    expect(cards.find((c) => c.key === "co")?.secondaryValueDisplay).toBe("1.85 mg/m³");
    expect(cards.find((c) => c.key === "dust")?.valueDisplay).toBe("42.0");
    expect(cards.find((c) => c.key === "aerosolOpticalDepth")?.valueDisplay).toBe("0.85");
  });

  it("derives AQI scale bands, visual meta, badges, and activity safety matrix", () => {
    const epaBands = getAqiScaleBands("US_EPA");
    const cpcbBands = getAqiScaleBands("INDIA_CPCB");
    expect(epaBands).toHaveLength(6);
    expect(cpcbBands).toHaveLength(6);

    expect(getAqiVisualMeta(175, "INDIA_CPCB", "Moderately Polluted")).toMatchObject({
      label: "Moderately Polluted",
      severityLevel: "usg",
    });
    expect(getAqiVisualMeta(175, "US_EPA", "Unhealthy")).toMatchObject({
      label: "Unhealthy",
      severityLevel: "unhealthy",
    });

    expect(getSourceLabel("google-air-quality").label).toBe("Google Air Quality");
    expect(getWeatherSourceBadge("open-meteo").label).toBe("Open-Meteo Weather");
    expect(getAiModeBadge("gemini-live").label).toBe("Gemini Live");
    expect(getAiModeBadge(undefined).label).toBe("Deterministic Fallback");
    expect(getInversionMeta("severe").label).toBe("Severe Winter Inversion");
    expect(formatPressureTendency("falling").display).toBe("↓ Falling");
    expect(formatCloudCeiling(null)).toBe("Unlimited");
    expect(formatCloudCeiling(1250)).toBe("1,250 m");
    expect(formatDurationHoursMinutes(38100)).toBe("10h 35m");

    const severeMatrix = computeActivitySafetyMatrix(
      SAMPLE_REPORT.hourlyForecast[0]!,
      "INDIA_CPCB"
    );
    expect(severeMatrix.windowsSafe).toBe(false);
    expect(severeMatrix.walkJogLevel).toBe("indoors");
    expect(severeMatrix.maskGrade).toContain("N95");

    const safeMatrix = computeActivitySafetyMatrix(
      SAMPLE_REPORT.hourlyForecast[1]!,
      "US_EPA"
    );
    expect(safeMatrix.windowsSafe).toBe(true);
    expect(safeMatrix.walkJogLevel).toBe("ok");

    const cautionMatrix = computeActivitySafetyMatrix(
      { ...SAMPLE_REPORT.hourlyForecast[1]!, aqi: 125, pm25: 42 },
      "US_EPA"
    );
    expect(cautionMatrix.walkJogLevel).toBe("caution");
  });

  it("computes multi-day health outlook and atmospheric tones cleanly", () => {
    const daily: DailyForecastPoint[] = [
      {
        dateIso: "2026-11-26",
        dayLabel: "Today",
        weatherCode: 45,
        condition: "Winter haze",
        tempMaxC: 20,
        tempMinC: 8,
        realFeelMaxC: 19,
        realFeelMinC: 7,
        precipProbPct: 5,
        precipMm: 0,
        windMaxKmh: 10,
        gustMaxKmh: 15,
        uvMax: 4,
        daylightDurationSec: 38000,
        aqiPeak: 310,
        pm25Peak: 140,
        aqAvailable: true,
      },
      {
        dateIso: "2026-11-27",
        dayLabel: "Tomorrow",
        weatherCode: 1,
        condition: "Clear sky",
        tempMaxC: 22,
        tempMinC: 10,
        realFeelMaxC: 21,
        realFeelMinC: 9,
        precipProbPct: 10,
        precipMm: 0,
        windMaxKmh: 16,
        gustMaxKmh: 24,
        uvMax: 5,
        daylightDurationSec: 38000,
        aqiPeak: 120,
        pm25Peak: 40,
        aqAvailable: true,
      },
    ];

    const asthmaSeries = computeDailyHealthOutlook(
      {
        key: "asthma",
        label: "Asthma & Airway",
        category: "respiratory",
        tier: "Very High",
        score: 84,
        reason: "High PM2.5",
        available: true,
      },
      daily,
      "INDIA_CPCB"
    );
    expect(asthmaSeries).toHaveLength(2);
    expect(asthmaSeries[0]?.score).toBe(84);
    expect(asthmaSeries[1]?.score).toBeLessThan(84);

    expect(
      getHealthCardVisualMeta({
        key: "pollen",
        label: "Pollen",
        category: "allergen",
        tier: "Low",
        score: 0,
        reason: "Unavailable",
        available: false,
      }).modeLabel
    ).toBe("Feed Unavailable");

    expect(resolveAtmosphereToneFromReport(null)).toBe("sunny");
    expect(resolveAtmosphereToneFromReport(SAMPLE_REPORT)).toBe("haze");
    expect(
      resolveAtmosphereToneFromReport({
        ...SAMPLE_REPORT,
        weather: { ...SAMPLE_REPORT.weather, conditionText: "Heavy rain", precipitationProbPct: 85 },
      })
    ).toBe("rain");
    expect(
      resolveAtmosphereToneFromReport({
        ...SAMPLE_REPORT,
        weather: { ...SAMPLE_REPORT.weather, conditionText: "Clear", precipitationProbPct: 0 },
        hourlyForecast: [{ ...SAMPLE_REPORT.hourlyForecast[0]!, isDay: false }],
      })
    ).toBe("night");
  });

  it("formats dates, errors, profile drafts, and community bulletins", () => {
    expect(formatHourLabel("2026-11-26T14:30:00Z", 0)).toBe("14:30");
    expect(formatHourLabel("invalid", 7)).toBe("07:00");
    expect(extractHourOfDay("2026-11-26T21:00:00Z", 0)).toBe(21);
    expect(extractHourOfDay("invalid", 5)).toBe(5);
    expect(formatObservedTime("invalid-date")).toBe("invalid-date");

    expect(getErrorMessage(new Error("Boom"), "Fallback")).toBe("Boom");
    expect(getErrorMessage("raw string", "Fallback")).toBe("Fallback");

    expect(formatNumber(Number.NaN, 1)).toBe("0");
    expect(formatCountLabel(1, "member")).toBe("1 member");
    expect(formatCountLabel(3, "member")).toBe("3 members");
    expect(getStandardLabel("US_EPA")).toBe("US EPA 2024");
    expect(getStandardFormalLabel("INDIA_CPCB")).toBe("India CPCB NAQI");

    const input = profileToProfileInput(SAMPLE_PROFILE);
    expect(input.city).toBe("New Delhi");
    expect(input.members[0]?.outdoorHoursDaily).toBe(1);

    const draft = buildBlankProfileDraft(SAMPLE_REPORT, "INDIA_CPCB");
    expect(draft.city).toBe("New Delhi");
    expect(draft.aqiStandard).toBe("INDIA_CPCB");

    const plan: GeneratedSmogPlan = {
      id: "plan-1",
      profileId: SAMPLE_PROFILE.id,
      generatedAtIso: "2026-11-26T08:00:00Z",
      city: "New Delhi",
      aqi: 320,
      aqiStandard: "INDIA_CPCB",
      summary: "Test summary",
      alertLevel: "emergency",
      routineSteps: [
        {
          id: "s1",
          timeWindow: "06:00–10:00",
          title: "Seal Windows",
          action: "Keep windows closed.",
          rationale: "Inversion",
          targetGroups: ["infant_child"],
          priority: "critical",
          estimatedPm25ReductionPct: 60,
        },
      ],
      iaqHacks: [
        {
          id: "h1",
          title: "DIY Box",
          category: "filtration",
          costTier: "low_cost_diy",
          estimatedCostUsd: 65,
          effectivenessPct: 80,
          steps: ["Tape 4 filters"],
          safetyNote: "Use UL fan.",
        },
      ],
      sustainableAlternatives: [
        {
          id: "a1",
          domain: "commute",
          currentHabit: "Car",
          recommendedSwap: "Metro",
          co2eSavedKgPerWeek: 12,
          pm25SavedMgPerWeek: 500,
          noxSavedMgPerWeek: 1500,
          feasibility: "immediate",
        },
      ],
      directImpact: {
        pm25InhaledBaselineUg: 900,
        pm25InhaledMitigatedUg: 300,
        pm25DoseSavedUg: 600,
        cigaretteEquivalentReduced: 2.3,
        co2eSavedKg: 12,
        pm25EmittedSavedMg: 500,
        noxSavedMg: 1500,
        community100HomesCo2eKg: 1200,
        community100HomesPm25SavedG: 50,
      },
      telemetry: {
        model: "gemini-3.1-flash-lite",
        aiMode: "deterministic-fallback",
        latencyMs: 5,
        systemPromptPreview: "Preview...",
        contextDigest: "Digest",
        schemaEnforced: true,
      },
    };

    const bulletin = buildCommunityBulletin(SAMPLE_REPORT, SAMPLE_PROFILE, plan);
    expect(bulletin).toContain("NEW DELHI, INDIA");
    expect(bulletin).toContain("1200.0 kg CO2e/week");
    expect(bulletin).toContain("50.0 g PM2.5/week");
  });
});
