import {
  computeCloudCeilingM,
  computeDewPointC,
  computeFeelsLikeShade,
  computeIndoorHumidityEstimate,
  computePressureTendency,
  computeSolarBrightnessIndex,
} from "@/domain";
import type {
  AstronomyMetrics,
  MinuteCastStep,
  WeatherMetrics,
} from "@/types/contracts";
import { clamp, clampNonNegative, roundTo } from "@/utils/math";
import type {
  DailyWeatherSlice,
  HourlyWeatherSlice,
  WeatherTelemetryBundle,
} from "./types";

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

const SYNODIC_MONTH_DAYS = 29.53058867;
const KNOWN_NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);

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
 * Summarizes a 15-minute MinuteCast precipitation step concisely.
 */
export function formatMinuteCastSummary(precipMm: number, weatherCode: number): string {
  const safeMm = roundTo(clampNonNegative(precipMm), 2);
  if (safeMm <= 0.05) {
    if (weatherCode === 45 || weatherCode === 48) return "Dry (Haze / Fog)";
    return "Dry (0.0 mm)";
  }
  if (weatherCode >= 95) return `Storm rain (${safeMm.toFixed(1)} mm)`;
  if (safeMm < 0.5) return `Light rain (${safeMm.toFixed(1)} mm)`;
  if (safeMm < 2.0) return `Moderate rain (${safeMm.toFixed(1)} mm)`;
  return `Heavy rain (${safeMm.toFixed(1)} mm)`;
}

/**
 * Formats an ISO date (`YYYY-MM-DD`) into `"Today"`, `"Tomorrow"`, or weekday abbreviation.
 */
export function formatDailyLabel(dateIso: string, index: number): string {
  if (index === 0) return "Today";
  if (index === 1) return "Tomorrow";
  const parsed = new Date(`${dateIso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return `Day ${index + 1}`;
  }
  return parsed.toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
}

/**
 * Maps Open-Meteo `moon_phase` (`0..1`) to human label and approximate illumination percentage.
 */
export function moonPhaseToLabelAndIllumination(rawPhase: unknown): {
  moonPhaseLabel: string;
  moonIlluminationPct: number;
} {
  const phase =
    typeof rawPhase === "number" && Number.isFinite(rawPhase)
      ? ((rawPhase % 1) + 1) % 1
      : computeApproximateMoonCycle(new Date());

  const illumination = Math.round(50 * (1 - Math.cos(2 * Math.PI * phase)));

  let moonPhaseLabel = "New Moon";
  if (phase < 0.06 || phase >= 0.94) moonPhaseLabel = "New Moon";
  else if (phase < 0.21) moonPhaseLabel = "Waxing Crescent";
  else if (phase < 0.29) moonPhaseLabel = "First Quarter";
  else if (phase < 0.46) moonPhaseLabel = "Waxing Gibbous";
  else if (phase < 0.54) moonPhaseLabel = "Full Moon";
  else if (phase < 0.71) moonPhaseLabel = "Waning Gibbous";
  else if (phase < 0.79) moonPhaseLabel = "Last Quarter";
  else moonPhaseLabel = "Waning Crescent";

  return {
    moonPhaseLabel,
    moonIlluminationPct: clamp(illumination, 0, 100),
  };
}

/**
 * Computes approximate lunar cycle fraction `[0, 1)` for fallback/missing moon phase telemetry.
 */
export function computeApproximateMoonCycle(date: Date): number {
  const daysSinceRef = (date.getTime() - KNOWN_NEW_MOON_MS) / 86_400_000;
  const cycle = (daysSinceRef % SYNODIC_MONTH_DAYS) / SYNODIC_MONTH_DAYS;
  return (cycle + 1) % 1;
}

/**
 * Maps Google Weather moon phase enum string to human label and approximate illumination.
 */
export function googleMoonPhaseToLabel(rawPhase: string | undefined): {
  moonPhaseLabel: string;
  moonIlluminationPct: number;
} {
  if (!rawPhase) {
    return moonPhaseToLabelAndIllumination(undefined);
  }
  const normalized = rawPhase.toUpperCase();
  const map: Record<string, { label: string; pct: number }> = {
    NEW_MOON: { label: "New Moon", pct: 0 },
    WAXING_CRESCENT: { label: "Waxing Crescent", pct: 25 },
    FIRST_QUARTER: { label: "First Quarter", pct: 50 },
    WAXING_GIBBOUS: { label: "Waxing Gibbous", pct: 75 },
    FULL_MOON: { label: "Full Moon", pct: 100 },
    WANING_GIBBOUS: { label: "Waning Gibbous", pct: 75 },
    LAST_QUARTER: { label: "Last Quarter", pct: 50 },
    WANING_CRESCENT: { label: "Waning Crescent", pct: 25 },
  };
  const found = map[normalized];
  if (found) {
    return { moonPhaseLabel: found.label, moonIlluminationPct: found.pct };
  }
  return moonPhaseToLabelAndIllumination(undefined);
}

/**
 * Estimates thunderstorm probability (%) from convective CAPE (J/kg), WMO code, and precip probability.
 */
export function computeThunderstormProbPct(
  capeJKg: number | undefined,
  weatherCode: number | undefined,
  precipProbPct: number
): number {
  const safePrecip = clamp(precipProbPct, 0, 100);
  if (typeof weatherCode === "number" && weatherCode >= 95) {
    return Math.round(clamp(Math.max(safePrecip, 65), 0, 100));
  }
  if (typeof capeJKg !== "number" || !Number.isFinite(capeJKg) || capeJKg <= 150) {
    return 0;
  }
  const capeFactor = clamp((capeJKg - 150) / 1800, 0, 1);
  const rainSupport = clamp(safePrecip / 100, 0.15, 1);
  return Math.round(clamp(capeFactor * rainSupport * 80, 0, 95));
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
 * Extracts day-0 `AstronomyMetrics` from mapped daily slices without unsafe non-null assertions.
 */
export function extractAstronomyFromDaily(
  daily: ReadonlyArray<DailyWeatherSlice>
): AstronomyMetrics | undefined {
  const day0 = daily[0];
  if (!day0) {
    return undefined;
  }
  return {
    sunriseIso: day0.sunriseIso,
    sunsetIso: day0.sunsetIso,
    daylightDurationSec: day0.daylightDurationSec,
    sunshineDurationSec: day0.sunshineDurationSec,
    moonriseIso: day0.moonriseIso,
    moonsetIso: day0.moonsetIso,
    moonPhaseLabel: day0.moonPhaseLabel,
    moonIlluminationPct: day0.moonIlluminationPct,
  };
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
    const isDay = hourOfDay >= 6 && hourOfDay < 18;

    const temperatureC = isNorthernBasin
      ? isAfternoon
        ? 19.5
        : 9.2
      : isAfternoon
        ? 21.0
        : 12.5;
    const windSpeedKmh = isAfternoon ? 13.5 : isNightOrMorning ? 3.8 : 7.2;
    const windGustsKmh = roundTo(windSpeedKmh * 1.45, 1);
    const feelsLikeC = roundTo(temperatureC - (windSpeedKmh > 10 ? 1.2 : 0.4), 1);
    const shortwaveRadiationWm2 = isDay ? (isAfternoon ? 560 : 280) : 0;
    const feelsLikeShadeC = computeFeelsLikeShade(
      feelsLikeC,
      shortwaveRadiationWm2,
      isDay
    );
    const humidityPct = isAfternoon ? 44 : 76;
    const dewPointC = computeDewPointC(temperatureC, humidityPct);
    const windDirectionDeg = isAfternoon ? 295 : 315;
    const pressureHpa = isNorthernBasin ? 1018 : 1014;
    const precipitationProbPct = isAfternoon ? 5 : 10;
    const uvIndex = isAfternoon ? 5.2 : 0.4;
    const cloudCoverPct = isNightOrMorning ? 42 : 24;
    const cloudCoverLowPct = isNightOrMorning ? 28 : 12;
    const cloudCoverMidPct = 10;
    const visibilityKm = isNorthernBasin && isNightOrMorning ? 1.8 : 8.5;
    const conditionText = isNightOrMorning ? "Winter haze / Fog" : "Hazy sun";
    const boundaryLayerHeightM = isAfternoon ? 780 : isNightOrMorning ? 155 : 340;

    hourly.push({
      timestampIso: ts.toISOString(),
      temperatureC,
      feelsLikeC,
      feelsLikeShadeC,
      humidityPct,
      dewPointC,
      windSpeedKmh,
      windGustsKmh,
      windDirectionDeg,
      windCompass: degreesToCompass(windDirectionDeg),
      pressureHpa,
      pressureMslHpa: pressureHpa,
      precipitationProbPct,
      precipitationMm: 0,
      uvIndex,
      cloudCoverPct,
      cloudCoverLowPct,
      cloudCoverMidPct,
      cloudCoverHighPct: 12,
      visibilityKm,
      isDay,
      shortwaveRadiationWm2,
      capeJKg: 40,
      thunderstormProbPct: 0,
      conditionText,
      boundaryLayerHeightM,
    });
  }

  const first = hourly[0];
  const tempC = first?.temperatureC ?? 14;
  const humidityPct = clamp(first?.humidityPct ?? 65, 0, 100);
  const dewPointC = first?.dewPointC ?? computeDewPointC(tempC, humidityPct);
  const indoor = computeIndoorHumidityEstimate(dewPointC);
  const cloudCeilingM = computeCloudCeilingM(
    tempC,
    dewPointC,
    first?.cloudCoverLowPct,
    first?.cloudCoverMidPct
  );
  const uvIndexMax = roundTo(
    Math.max(...hourly.map((h) => h.uvIndex), first?.uvIndex ?? 1),
    1
  );
  const solarBrightnessIndex = computeSolarBrightnessIndex(
    first?.shortwaveRadiationWm2,
    first?.cloudCoverPct,
    first?.isDay
  );

  const current: WeatherMetrics = {
    temperatureC: tempC,
    feelsLikeC: first?.feelsLikeC ?? 13.5,
    feelsLikeShadeC: first?.feelsLikeShadeC ?? first?.feelsLikeC ?? 13.5,
    humidityPct,
    dewPointC,
    indoorHumidityEstPct: indoor.indoorHumidityEstPct,
    indoorComfortLabel: indoor.indoorComfortLabel,
    windSpeedKmh: clampNonNegative(first?.windSpeedKmh ?? 5),
    windGustsKmh: clampNonNegative(first?.windGustsKmh ?? 7.5),
    windDirectionDeg: normalizeWindDegrees(first?.windDirectionDeg ?? 310),
    windCompass: first?.windCompass ?? "NW",
    pressureHpa: clampNonNegative(first?.pressureHpa ?? 1016),
    pressureTendency: computePressureTendency(
      first?.pressureHpa ?? 1016,
      first?.pressureHpa ?? 1016
    ),
    precipitationProbPct: clamp(first?.precipitationProbPct ?? 5, 0, 100),
    uvIndex: clampNonNegative(first?.uvIndex ?? 1),
    uvIndexMax,
    cloudCoverPct: first?.cloudCoverPct ?? 25,
    visibilityKm: first?.visibilityKm ?? 6,
    cloudCeilingM,
    solarBrightnessIndex,
    conditionText: first?.conditionText ?? "Winter haze",
    weatherSource: "deterministic-fallback",
  };

  const minuteCast: MinuteCastStep[] = Array.from({ length: 8 }, (_, idx) => {
    const ts = new Date(now.getTime() + idx * 15 * 60_000);
    return {
      timestampIso: ts.toISOString(),
      precipMm: 0,
      weatherCode: isNorthernBasin ? 45 : 2,
      summary: formatMinuteCastSummary(0, isNorthernBasin ? 45 : 2),
    };
  });

  const daily: DailyWeatherSlice[] = Array.from({ length: 5 }, (_, idx) => {
    const dayDt = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + idx)
    );
    const dateIso = dayDt.toISOString().slice(0, 10);
    const cycleAtDay = computeApproximateMoonCycle(dayDt);
    const moon = moonPhaseToLabelAndIllumination(cycleAtDay);
    const wave = Math.sin(idx * 0.7) * 1.4;
    const tempMaxC = roundTo((isNorthernBasin ? 20.2 : 22.0) + wave, 1);
    const tempMinC = roundTo((isNorthernBasin ? 8.8 : 12.2) + wave * 0.6, 1);
    const sunriseIso = `${dateIso}T06:48:00Z`;
    const sunsetIso = `${dateIso}T17:26:00Z`;
    const daylightDurationSec = 38280;
    const sunshineDurationSec = 26400;
    const weatherCode = idx % 4 === 2 ? 2 : isNorthernBasin ? 45 : 1;

    return {
      dateIso,
      dayLabel: formatDailyLabel(dateIso, idx),
      weatherCode,
      condition: wmoWeatherCodeToText(weatherCode),
      tempMaxC,
      tempMinC,
      realFeelMaxC: roundTo(tempMaxC - 0.6, 1),
      realFeelMinC: roundTo(tempMinC - 1.1, 1),
      precipProbPct: idx % 5 === 3 ? 25 : 10,
      precipMm: idx % 5 === 3 ? 0.6 : 0,
      windMaxKmh: roundTo(11 + (idx % 3) * 2.4, 1),
      gustMaxKmh: roundTo(17 + (idx % 3) * 3.5, 1),
      windDirectionDominantDeg: 305,
      windCompass: "NW",
      uvMax: isNorthernBasin ? 4.8 : 5.6,
      sunriseIso,
      sunsetIso,
      daylightDurationSec,
      sunshineDurationSec,
      moonriseIso: `${dateIso}T19:15:00Z`,
      moonsetIso: `${dateIso}T07:40:00Z`,
      moonPhaseLabel: moon.moonPhaseLabel,
      moonIlluminationPct: moon.moonIlluminationPct,
      thunderstormProbPct: 0,
      cloudCoverPct: idx % 4 === 2 ? 48 : 26,
    };
  });

  const astronomy = extractAstronomyFromDaily(daily);

  return { current, hourly, daily, minuteCast, astronomy, pressureDelta3hHpa: 0 };
}
