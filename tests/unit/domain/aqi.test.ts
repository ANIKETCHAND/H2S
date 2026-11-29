import { describe, expect, it } from "vitest";
import type { HourlyForecastPoint, PollutantMetrics } from "@/types/contracts";
import {
  assessInversionRisk,
  buildHealthAdvisory,
  categoryForStandardAqi,
  computeIndiaCpcbAqi,
  computeUsEpaAqi,
  computeWhoExceedance,
  selectBestVentilationWindow,
} from "@/domain";

const ZERO_POLLUTANTS: PollutantMetrics = {
  pm25: 0,
  pm10: 0,
  no2: 0,
  o3: 0,
  so2: 0,
  co: 0,
};

function withPm25(pm25: number): PollutantMetrics {
  return { ...ZERO_POLLUTANTS, pm25 };
}

describe("computeUsEpaAqi (May 2024 breakpoints)", () => {
  it.each([
    [0.0, 0, "Good"],
    [9.0, 50, "Good"],
    [9.04, 50, "Good"],
    [9.1, 51, "Moderate"],
    [35.4, 100, "Moderate"],
    [35.5, 101, "Unhealthy for Sensitive Groups"],
    [55.4, 150, "Unhealthy for Sensitive Groups"],
    [55.5, 151, "Unhealthy"],
    [125.4, 200, "Unhealthy"],
    [125.5, 201, "Very Unhealthy"],
    [225.4, 300, "Very Unhealthy"],
    [225.5, 301, "Hazardous"],
    [325.4, 500, "Hazardous"],
    [325.5, 500, "Hazardous"],
    [326.0, 501, "Hazardous"],
    [500.4, 849, "Hazardous"],
  ])("maps PM2.5=%s ug/m3 to AQI=%i (%s)", (pm25, expectedAqi, expectedCategory) => {
    const res = computeUsEpaAqi(withPm25(pm25));
    expect(res.aqi).toBe(expectedAqi);
    expect(res.category).toBe(expectedCategory);
    expect(res.dominantPollutant).toBe("pm25");
  });

  it("extends beyond 500 monotonically for extreme wildfire/smog PM2.5", () => {
    const at500 = computeUsEpaAqi(withPm25(325.4));
    const at650 = computeUsEpaAqi(withPm25(650));
    expect(at500.aqi).toBe(500);
    expect(at650.aqi).toBeGreaterThan(at500.aqi);
    expect(at650.category).toBe("Hazardous");
  });

  it("identifies non-PM2.5 dominant pollutants (PM10, NO2, O3, SO2, CO)", () => {
    expect(computeUsEpaAqi({ ...ZERO_POLLUTANTS, pm10: 254 })).toMatchObject({
      dominantPollutant: "pm10",
      aqi: 150,
    });

    // 150 ppb O3 ~ 294.45 ug/m3 -> Very Unhealthy (247)
    expect(computeUsEpaAqi({ ...ZERO_POLLUTANTS, o3: 295 })).toMatchObject({
      dominantPollutant: "o3",
      aqi: 247,
    });

    // 400 ppb NO2 ~ 753 ug/m3 -> Unhealthy (158)
    expect(computeUsEpaAqi({ ...ZERO_POLLUTANTS, no2: 753 })).toMatchObject({
      dominantPollutant: "no2",
      aqi: 158,
    });

    // 200 ppb SO2 ~ 524 ug/m3 -> Unhealthy (157)
    expect(computeUsEpaAqi({ ...ZERO_POLLUTANTS, so2: 524 })).toMatchObject({
      dominantPollutant: "so2",
      aqi: 157,
    });

    // 10 ppm CO ~ 11,456 ug/m3 -> USG (109)
    expect(computeUsEpaAqi({ ...ZERO_POLLUTANTS, co: 11456 })).toMatchObject({
      dominantPollutant: "co",
      aqi: 109,
    });
  });

  it("enforces zero-NaN invariants for negative, NaN, and Infinity inputs", () => {
    const res = computeUsEpaAqi({
      pm25: Number.NaN,
      pm10: -12,
      no2: Number.POSITIVE_INFINITY,
      o3: Number.NEGATIVE_INFINITY,
      so2: -0.5,
      co: Number.NaN,
    });
    expect(Number.isFinite(res.aqi)).toBe(true);
    expect(res.aqi).toBe(0);
    expect(res.category).toBe("Good");
    for (const val of Object.values(res.subIndices)) {
      expect(Number.isFinite(val)).toBe(true);
      expect(val).toBe(0);
    }
  });
});

describe("computeIndiaCpcbAqi (NAQI breakpoints)", () => {
  it.each([
    [0, 0, "Good"],
    [30, 50, "Good"],
    [31, 51, "Satisfactory"],
    [60, 100, "Satisfactory"],
    [61, 101, "Moderately Polluted"],
    [90, 200, "Moderately Polluted"],
    [91, 201, "Poor"],
    [120, 300, "Poor"],
    [121, 301, "Very Poor"],
    [250, 400, "Very Poor"],
    [251, 401, "Severe"],
    [380, 500, "Severe"],
    [650, 500, "Severe"],
  ])("maps PM2.5=%s ug/m3 to CPCB NAQI=%i (%s)", (pm25, expectedAqi, expectedCategory) => {
    const res = computeIndiaCpcbAqi(withPm25(pm25));
    expect(res.aqi).toBe(expectedAqi);
    expect(res.category).toBe(expectedCategory);
    expect(res.dominantPollutant).toBe("pm25");
  });

  it("evaluates PM10, NO2, O3, SO2, and CO (mg/m3 conversion) correctly", () => {
    expect(computeIndiaCpcbAqi({ ...ZERO_POLLUTANTS, pm10: 350 })).toMatchObject({
      aqi: 300,
      category: "Poor",
      dominantPollutant: "pm10",
    });
    expect(computeIndiaCpcbAqi({ ...ZERO_POLLUTANTS, no2: 280 })).toMatchObject({
      aqi: 300,
      category: "Poor",
      dominantPollutant: "no2",
    });
    expect(computeIndiaCpcbAqi({ ...ZERO_POLLUTANTS, o3: 208 })).toMatchObject({
      aqi: 300,
      category: "Poor",
      dominantPollutant: "o3",
    });
    expect(computeIndiaCpcbAqi({ ...ZERO_POLLUTANTS, so2: 800 })).toMatchObject({
      aqi: 300,
      category: "Poor",
      dominantPollutant: "so2",
    });
    // 17 mg/m3 CO = 17,000 ug/m3 -> Poor (300)
    expect(computeIndiaCpcbAqi({ ...ZERO_POLLUTANTS, co: 17000 })).toMatchObject({
      aqi: 300,
      category: "Poor",
      dominantPollutant: "co",
    });
  });
});

describe("computeWhoExceedance", () => {
  it("computes exact multiples against WHO 2021 AQGs including CO 4 mg/m3", () => {
    const res = computeWhoExceedance({
      pm25: 150, // 10x 24h (15), 30x annual (5)
      pm10: 180, // 4x 24h (45)
      no2: 50, // 2x 24h (25)
      o3: 100, // 1x 8h (100)
      so2: 20, // 0.5x 24h (40)
      co: 4000, // 1x 24h (4 mg/m3 = 4000 ug/m3)
    });
    expect(res.pm25Ratio24h).toBe(10);
    expect(res.pm25RatioAnnual).toBe(30);
    expect(res.pm10Ratio24h).toBe(4);
    expect(res.no2Ratio24h).toBe(2);
    expect(res.o3Ratio8h).toBe(1);
    expect(res.so2Ratio24h).toBe(0.5);
    expect(res.coRatio24h).toBe(1);
    expect(res.maxRatio24h).toBe(10);
    expect(res.worstPollutant).toBe("pm25");
    expect(res.exceedsAny24h).toBe(true);
  });

  it("reports no exceedance when all values are within WHO 2021 limits", () => {
    const res = computeWhoExceedance({
      pm25: 5,
      pm10: 15,
      no2: 10,
      o3: 60,
      so2: 12,
      co: 500,
    });
    expect(res.exceedsAny24h).toBe(false);
    expect(res.maxRatio24h).toBeLessThanOrEqual(1);
  });
});

describe("assessInversionRisk, selectBestVentilationWindow, and buildHealthAdvisory", () => {
  it("distinguishes low, moderate, high, and severe inversion episodes", () => {
    const low = assessInversionRisk({
      pm25: 10,
      windSpeedKmh: 22,
      boundaryLayerHeightM: 1100,
      temperatureC: 21,
    });
    const moderate = assessInversionRisk({
      pm25: 40,
      windSpeedKmh: 11,
      boundaryLayerHeightM: 390,
      temperatureC: 15,
    });
    const high = assessInversionRisk({
      pm25: 75,
      windSpeedKmh: 6,
      boundaryLayerHeightM: 210,
      temperatureC: 4,
    });
    const severe = assessInversionRisk({
      pm25: 230,
      no2: 110,
      windSpeedKmh: 2.5,
      boundaryLayerHeightM: 95,
      temperatureC: 5,
    });

    expect(low.risk).toBe("low");
    expect(moderate.risk).toBe("moderate");
    expect(high.risk).toBe("high");
    expect(severe.risk).toBe("severe");
    expect(low.score).toBeLessThan(moderate.score);
    expect(moderate.score).toBeLessThan(high.score);
    expect(high.score).toBeLessThan(severe.score);
  });

  it("picks the cleanest midday ventilation window when safe and seals windows during severe smog", () => {
    const cleanAfternoonForecast: HourlyForecastPoint[] = Array.from({ length: 24 }, (_, hour) => {
      const isAfternoon = hour >= 13 && hour <= 15;
      const pm25 = isAfternoon ? 22 : 95;
      return {
        timestampIso: `2026-11-26T${String(hour).padStart(2, "0")}:00:00Z`,
        hourLabel: `${String(hour).padStart(2, "0")}:00`,
        aqi: isAfternoon ? 72 : 172,
        pm25,
        pm10: pm25 * 1.4,
        inversionRisk: isAfternoon ? "low" : "high",
        windSpeedKmh: isAfternoon ? 16 : 4,
        boundaryLayerHeightM: isAfternoon ? 950 : 180,
        ventilationWindowOpen: false,
      };
    });

    const openWindow = selectBestVentilationWindow(cleanAfternoonForecast);
    expect(openWindow.shouldOpenWindows).toBe(true);
    expect(openWindow.openIndices).toEqual([13, 14, 15]);
    expect(openWindow.windowLabel).toContain("13:00–15:00");

    const severeForecast: HourlyForecastPoint[] = cleanAfternoonForecast.map((pt) => ({
      ...pt,
      pm25: pt.hourLabel.startsWith("14") ? 145 : 260,
      aqi: 260,
      inversionRisk: "severe",
    }));
    const sealed = selectBestVentilationWindow(severeForecast);
    expect(sealed.shouldOpenWindows).toBe(false);
    expect(sealed.openIndices).toEqual([]);
    expect(sealed.windowLabel.toLowerCase()).toContain("seal");

    const empty = selectBestVentilationWindow([]);
    expect(empty.shouldOpenWindows).toBe(false);
    expect(empty.openIndices).toEqual([]);
  });

  it("builds non-empty standard-specific health advisories and distinguishes CPCB 151–200 from US EPA Unhealthy", () => {
    const advisory = buildHealthAdvisory({
      standard: "INDIA_CPCB",
      aqi: 412,
      category: "Severe",
      dominantPollutant: "pm25",
      inversionRisk: "severe",
      pm25: 270,
    });
    expect(advisory).toContain("India CPCB NAQI 412");
    expect(advisory).toContain("N95/KN95");

    const cpcbModerate = buildHealthAdvisory({
      standard: "INDIA_CPCB",
      aqi: 175,
      category: "Moderately Polluted",
      dominantPollutant: "pm25",
      inversionRisk: "moderate",
      pm25: 82,
    });
    expect(cpcbModerate).toContain("Sensitive groups should shorten vigorous outdoor activity");
    expect(cpcbModerate).not.toContain("stay indoors during peak smog");

    const epaUnhealthy = buildHealthAdvisory({
      standard: "US_EPA",
      aqi: 175,
      category: "Unhealthy",
      dominantPollutant: "pm25",
      inversionRisk: "moderate",
      pm25: 90,
    });
    expect(epaUnhealthy).toContain("stay indoors during peak smog");

    expect(categoryForStandardAqi(175, "INDIA_CPCB")).toBe("Moderately Polluted");
    expect(categoryForStandardAqi(175, "US_EPA")).toBe("Unhealthy");
  });
});
