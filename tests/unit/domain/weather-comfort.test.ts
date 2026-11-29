import { describe, expect, it } from "vitest";
import {
  computeCloudCeilingM,
  computeDewPointC,
  computeFeelsLikeShade,
  computeHealthAndActivityOutlook,
  computeIndoorHumidityEstimate,
  computePressureTendency,
  computeSolarBrightnessIndex,
  riskTierForScore,
  suitabilityTierForScore,
} from "@/domain";

describe("weather-comfort domain physics", () => {
  it("maps risk and suitability scores deterministically", () => {
    expect(riskTierForScore(90)).toBe("Extreme");
    expect(riskTierForScore(75)).toBe("Very High");
    expect(riskTierForScore(50)).toBe("High");
    expect(riskTierForScore(25)).toBe("Moderate");
    expect(riskTierForScore(10)).toBe("Low");

    expect(suitabilityTierForScore(75)).toBe("Good");
    expect(suitabilityTierForScore(50)).toBe("Fair");
    expect(suitabilityTierForScore(30)).toBe("Moderate");
    expect(suitabilityTierForScore(20)).toBe("Poor");
  });

  it("computes dew point and indoor humidity estimate via Magnus vapor pressure transfer", () => {
    const td = computeDewPointC(20, 50);
    expect(td).toBe(9.3);

    // Cold dry winter day heated to 21C indoor -> Dry (<30%)
    const freezing = computeIndoorHumidityEstimate(-10, 21);
    expect(freezing.indoorHumidityEstPct).toBeLessThan(30);
    expect(freezing.indoorComfortLabel).toBe("Dry");

    // Mild outdoor dew point 10C -> ~49% at 21C indoor -> Ideal (30-60%)
    const ideal = computeIndoorHumidityEstimate(10, 21);
    expect(ideal.indoorHumidityEstPct).toBeGreaterThanOrEqual(30);
    expect(ideal.indoorHumidityEstPct).toBeLessThanOrEqual(60);
    expect(ideal.indoorComfortLabel).toBe("Ideal");

    // Tropical muggy dew point 24C -> Humid (>60%)
    const muggy = computeIndoorHumidityEstimate(24, 21);
    expect(muggy.indoorHumidityEstPct).toBeGreaterThan(60);
    expect(muggy.indoorComfortLabel).toBe("Humid");
  });

  it("computes RealFeel Shade strictly <= apparent temperature and zero-solar invariant at night", () => {
    expect(computeFeelsLikeShade(28.4, 850, true)).toBeLessThan(28.4);
    expect(computeFeelsLikeShade(28.4, 850, false)).toBe(28.4);
    expect(computeFeelsLikeShade(18.0, 0, true)).toBe(18.0);
    expect(computeFeelsLikeShade(Number.NaN, Number.NaN, true)).toBe(15);
  });

  it("computes Espy LCL cloud ceiling and returns null (unlimited) when low+mid clouds < 20%", () => {
    expect(computeCloudCeilingM(20, 12, 10, 5)).toBeNull();
    expect(computeCloudCeilingM(20, 12, 0, 0)).toBeNull();

    // 125 * (20 - 12) = 1000 m
    expect(computeCloudCeilingM(20, 12, 45, 10)).toBe(1000);
    // Saturated fog clamped >= 50 m
    expect(computeCloudCeilingM(8, 8, 90, 20)).toBe(50);
  });

  it("classifies 3-hour barometric pressure tendency accurately", () => {
    expect(computePressureTendency(1018.5, 1017.0)).toBe("rising");
    expect(computePressureTendency(1018.0, 1017.0)).toBe("rising");
    expect(computePressureTendency(1015.0, 1016.0)).toBe("falling");
    expect(computePressureTendency(1014.2, 1016.0)).toBe("falling");
    expect(computePressureTendency(1016.4, 1016.0)).toBe("steady");
    expect(computePressureTendency(1016.0, undefined)).toBe("steady");
  });

  it("computes 0-10 AccuLumen solar brightness index", () => {
    expect(computeSolarBrightnessIndex(800, 10, false)).toBe(0);
    expect(computeSolarBrightnessIndex(950, 0, true)).toBe(10);
    expect(computeSolarBrightnessIndex(475, 40, true)).toBe(5);
    expect(computeSolarBrightnessIndex(undefined, 100, true)).toBeGreaterThanOrEqual(0);
    expect(computeSolarBrightnessIndex(undefined, 0, true)).toBeGreaterThan(7);
  });

  it("produces 8 deterministic health/activity cards with honest EU-only CAMS pollen note", () => {
    const delhiCards = computeHealthAndActivityOutlook({
      lat: 28.6139,
      lon: 77.209,
      usEpaAqi: 245,
      pm25: 175,
      pm10: 280,
      no2: 75,
      o3: 45,
      so2: 18,
      dust: 62,
      aerosolOpticalDepth: 0.95,
      inversionRisk: "severe",
      temperatureC: 9.0,
      feelsLikeC: 8.2,
      humidityPct: 82,
      windSpeedKmh: 3.1,
      windGustsKmh: 5.5,
      visibilityKm: 1.1,
      precipProbPct: 5,
      pressureTendency: "rising",
      pressureDelta3hHpa: 1.4,
      pollen: {
        available: false,
        note: "Open-Meteo CAMS pollen forecasts cover Europe only; monitor Dust & Dander and PM10 outside Europe.",
      },
    });

    expect(delhiCards).toHaveLength(8);
    const byKey = new Map(delhiCards.map((c) => [c.key, c]));
    expect(byKey.get("asthma")?.tier).toMatch(/High|Very High|Extreme/);
    expect(byKey.get("outdoor_running")?.tier).toBe("Poor");
    expect(byKey.get("window_airing")?.tier).toBe("Poor");
    expect(byKey.get("driving_visibility")?.tier).not.toBe("Good");

    const delhiPollen = byKey.get("pollen");
    expect(delhiPollen?.available).toBe(false);
    expect(delhiPollen?.note).toContain("Europe");

    const londonCards = computeHealthAndActivityOutlook({
      lat: 51.5074,
      lon: -0.1278,
      usEpaAqi: 28,
      pm25: 6.5,
      pm10: 14,
      no2: 16,
      o3: 42,
      so2: 4,
      inversionRisk: "low",
      temperatureC: 17.5,
      feelsLikeC: 17.2,
      humidityPct: 55,
      windSpeedKmh: 11,
      windGustsKmh: 16,
      visibilityKm: 18,
      precipProbPct: 10,
      pressureTendency: "steady",
      pollen: {
        available: true,
        grass: 95,
        birch: 22,
        dominantType: "Grass",
        note: "Copernicus CAMS European pollen forecast (grains/m3).",
      },
    });

    const londonByKey = new Map(londonCards.map((c) => [c.key, c]));
    expect(londonByKey.get("outdoor_running")?.tier).toBe("Good");
    expect(londonByKey.get("window_airing")?.tier).toBe("Good");
    expect(londonByKey.get("pollen")?.available).toBe(true);
    expect(londonByKey.get("pollen")?.reason).toContain("Grass");
  });
});
