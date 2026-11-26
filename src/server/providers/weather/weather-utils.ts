import { clamp, clampNonNegative, roundTo } from "@/utils/math";
import type { WeatherMetrics } from "@/types/contracts";
import type { HourlyWeatherSlice, WeatherTelemetryBundle } from "./types";

const COMPASS_POINTS = [
  "N",
  "NNE",
  "NE",
  "ENE",
  "E",
  "ESE",
  "SE",
  "SSE",
  "S",
  "SSW",
  "SW",
  "WSW",
  "W",
  "WNW",
  "NW",
  "NNW",
] as const;

const WMO_CODE_LABELS: Readonly<Record<number, string>> = {
  0: "Clear sky",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog / Winter haze",
  48: "Depositing rime fog",
  51: "Light drizzle",
  53: "Moderate drizzle",
  55: "Dense drizzle",
  56: "Freezing drizzle",
  57: "Dense freezing drizzle",
  61: "Slight rain",
  63: "Moderate rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Heavy freezing rain",
  71: "Slight snow",
  73: "Moderate snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Slight rain showers",
  81: "Moderate rain showers",
  82: "Violent rain showers",
  85: "Slight snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with slight hail",
  99: "Thunderstorm with heavy hail",
};

/**
 * Normalizes any wind direction degree value into `[0, 360)`.
 */
export function normalizeWindDegrees(rawDeg: unknown): number {
  if (typeof rawDeg !== "number" || !Number.isFinite(rawDeg)) {
    return 0;
  }
  const mod = ((rawDeg % 360) + 360) % 360;
  return roundTo(mod, 0);
}

/**
 * Converts meteorological wind azimuth degrees (`0` = North) into a 16-point compass string.
 */
export function degreesToCompass(deg: number): string {
  const normalized = normalizeWindDegrees(deg);
  const index = Math.round(normalized / 22.5) % 16;
  return COMPASS_POINTS[index] ?? "N";
}

/**
 * Converts WMO weather interpretation codes (Open-Meteo `weather_code`) to human-readable text.
 */
export function wmoWeatherCodeToText(code: unknown): string {
  if (typeof code !== "number" || !Number.isFinite(code)) {
    return "Clear / Haze";
  }
  return WMO_CODE_LABELS[Math.round(code)] ?? "Partly cloudy";
}

/**
 * Finds the index in an hourly ISO timestamp array matching the current local hour.
 */
export function findCurrentHourIndex(times: string[], utcOffsetSeconds: number): number {
  if (times.length === 0) return 0;
  const localNowMs = Date.now() + utcOffsetSeconds * 1000;
  const localHourPrefix = new Date(localNowMs).toISOString().slice(0, 13);
  const exactIdx = times.findIndex((t) => t.startsWith(localHourPrefix));
  return exactIdx >= 0 ? exactIdx : 0;
}

/**
 * Builds a seasonal winter-smog deterministic weather bundle when upstream weather APIs fail.
 */
export function buildDeterministicWeatherBundle(
  lat: number,
  lon: number,
  hours = 24
): WeatherTelemetryBundle {
  const isNorthernBasin = lat >= 24 && lat <= 35 && lon >= 68 && lon <= 90;
  const now = new Date();
  const hourly: HourlyWeatherSlice[] = [];

  for (let offset = 0; offset < hours; offset += 1) {
    const ts = new Date(now.getTime() + offset * 3600_000);
    const hourOfDay = ts.getUTCHours();
    const isAfternoon = hourOfDay >= 12 && hourOfDay <= 16;
    const isNightOrMorning = hourOfDay >= 19 || hourOfDay <= 8;

    const temperatureC = isNorthernBasin
      ? isAfternoon
        ? 19.5
        : 9.2
      : isAfternoon
        ? 21.0
        : 12.5;
    const windSpeedKmh = isAfternoon ? 13.5 : isNightOrMorning ? 3.8 : 7.2;
    const feelsLikeC = roundTo(temperatureC - (windSpeedKmh > 10 ? 1.2 : 0.4), 1);
    const humidityPct = isAfternoon ? 44 : 76;
    const windDirectionDeg = isAfternoon ? 295 : 315;
    const pressureHpa = isNorthernBasin ? 1018 : 1014;
    const precipitationProbPct = isAfternoon ? 5 : 10;
    const uvIndex = isAfternoon ? 5.2 : 0.4;
    const conditionText = isNightOrMorning ? "Winter haze / Fog" : "Hazy sun";
    const boundaryLayerHeightM = isAfternoon ? 780 : isNightOrMorning ? 155 : 340;

    hourly.push({
      timestampIso: ts.toISOString(),
      temperatureC,
      feelsLikeC,
      humidityPct,
      windSpeedKmh,
      windDirectionDeg,
      windCompass: degreesToCompass(windDirectionDeg),
      pressureHpa,
      precipitationProbPct,
      uvIndex,
      conditionText,
      boundaryLayerHeightM,
    });
  }

  const first = hourly[0];
  const current: WeatherMetrics = {
    temperatureC: first?.temperatureC ?? 14,
    feelsLikeC: first?.feelsLikeC ?? 13.5,
    humidityPct: clamp(first?.humidityPct ?? 65, 0, 100),
    windSpeedKmh: clampNonNegative(first?.windSpeedKmh ?? 5),
    windDirectionDeg: normalizeWindDegrees(first?.windDirectionDeg ?? 310),
    windCompass: first?.windCompass ?? "NW",
    pressureHpa: clampNonNegative(first?.pressureHpa ?? 1016),
    precipitationProbPct: clamp(first?.precipitationProbPct ?? 5, 0, 100),
    uvIndex: clampNonNegative(first?.uvIndex ?? 1),
    conditionText: first?.conditionText ?? "Winter haze",
    weatherSource: "deterministic-fallback",
  };

  return { current, hourly };
}
