import { getServerConfig } from "@/config/server.config";
import {
  computeCloudCeilingM,
  computeDewPointC,
  computeFeelsLikeShade,
  computeIndoorHumidityEstimate,
  computePressureTendency,
  computeSolarBrightnessIndex,
} from "@/domain";
import { logger } from "@/server/logging/logger";
import type { AstronomyMetrics } from "@/types/contracts";
import { clamp, clampNonNegative, roundTo } from "@/utils/math";
import type {
  DailyWeatherSlice,
  HourlyWeatherSlice,
  WeatherTelemetryBundle,
} from "./types";
import {
  degreesToCompass,
  formatDailyLabel,
  googleMoonPhaseToLabel,
  normalizeWindDegrees,
} from "./weather-utils";

interface GoogleWeatherEntry {
  currentTime?: string;
  isDaytime?: boolean;
  interval?: {
    startTime?: string;
    endTime?: string;
  };
  weatherCondition?: {
    description?: {
      text?: string;
    };
    type?: string;
  };
  temperature?: {
    degrees?: number;
  };
  feelsLikeTemperature?: {
    degrees?: number;
  };
  dewPoint?: {
    degrees?: number;
  };
  relativeHumidity?: number;
  uvIndex?: number;
  cloudCover?: number;
  thunderstormProbability?: number;
  visibility?: {
    distance?: number;
    unit?: string;
  };
  precipitation?: {
    probability?: {
      percent?: number;
    };
    qpf?: {
      quantity?: number;
    };
  };
  airPressure?: {
    meanSeaLevel?: {
      value?: number;
    };
  };
  wind?: {
    speed?: {
      value?: number;
    };
    gust?: {
      value?: number;
    };
    direction?: {
      degrees?: number;
      cardinal?: string;
    };
  };
}

interface GoogleForecastHoursResponse {
  forecastHours?: GoogleWeatherEntry[];
}

interface GoogleDayPart {
  weatherCondition?: {
    description?: { text?: string };
    type?: string;
  };
  relativeHumidity?: number;
  uvIndex?: number;
  cloudCover?: number;
  thunderstormProbability?: number;
  precipitation?: {
    probability?: { percent?: number };
    qpf?: { quantity?: number };
  };
  wind?: {
    speed?: { value?: number };
    gust?: { value?: number };
    direction?: { degrees?: number; cardinal?: string };
  };
}

interface GoogleForecastDayEntry {
  interval?: { startTime?: string; endTime?: string };
  displayDate?: { year?: number; month?: number; day?: number };
  daytimeForecast?: GoogleDayPart;
  nighttimeForecast?: GoogleDayPart;
  fullDayForecast?: GoogleDayPart;
  maxTemperature?: { degrees?: number };
  minTemperature?: { degrees?: number };
  feelsLikeMaxTemperature?: { degrees?: number };
  feelsLikeMinTemperature?: { degrees?: number };
  sunEvents?: {
    sunriseTime?: string;
    sunsetTime?: string;
  };
  moonEvents?: {
    moonPhase?: string;
    moonriseTimes?: string[];
    moonsetTimes?: string[];
  };
}

interface GoogleForecastDaysResponse {
  forecastDays?: GoogleForecastDayEntry[];
}

function humanizeWeatherType(rawType: string | undefined): string {
  if (!rawType) return "Clear";
  return rawType
    .toLowerCase()
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function parseGoogleVisibilityKm(entry: GoogleWeatherEntry): number | undefined {
  const dist = entry.visibility?.distance;
  if (typeof dist !== "number" || !Number.isFinite(dist) || dist < 0) {
    return undefined;
  }
  const unit = entry.visibility?.unit?.toUpperCase();
  if (unit === "MILES") return roundTo(dist * 1.60934, 1);
  if (unit === "METERS") return roundTo(dist / 1000, 1);
  return roundTo(dist, 1);
}

function mapGoogleEntryToSlice(
  entry: GoogleWeatherEntry,
  fallbackIso: string
): HourlyWeatherSlice | null {
  const temp = entry.temperature?.degrees;
  if (typeof temp !== "number" || !Number.isFinite(temp)) {
    return null;
  }

  const feelsLike = entry.feelsLikeTemperature?.degrees;
  const temperatureC = roundTo(temp, 1);
  const feelsLikeC = roundTo(
    typeof feelsLike === "number" && Number.isFinite(feelsLike) ? feelsLike : temperatureC,
    1
  );
  const humidityPct = roundTo(
    clamp(
      typeof entry.relativeHumidity === "number" && Number.isFinite(entry.relativeHumidity)
        ? entry.relativeHumidity
        : 50,
      0,
      100
    ),
    0
  );
  const rawDew = entry.dewPoint?.degrees;
  const dewPointC =
    typeof rawDew === "number" && Number.isFinite(rawDew)
      ? roundTo(rawDew, 1)
      : computeDewPointC(temperatureC, humidityPct);

  const windSpeedKmh = roundTo(clampNonNegative(entry.wind?.speed?.value, 0), 1);
  const rawGust = entry.wind?.gust?.value;
  const windGustsKmh =
    typeof rawGust === "number" && Number.isFinite(rawGust)
      ? roundTo(clampNonNegative(rawGust), 1)
      : undefined;
  const windDirectionDeg = normalizeWindDegrees(entry.wind?.direction?.degrees);
  const rawCardinal = entry.wind?.direction?.cardinal?.trim();
  const windCompass =
    rawCardinal && rawCardinal.length > 0
      ? rawCardinal
      : degreesToCompass(windDirectionDeg);
  const pressureHpa = roundTo(
    clampNonNegative(entry.airPressure?.meanSeaLevel?.value, 1013),
    1
  );
  const precipitationProbPct = roundTo(
    clamp(
      typeof entry.precipitation?.probability?.percent === "number" &&
        Number.isFinite(entry.precipitation.probability.percent)
        ? entry.precipitation.probability.percent
        : 0,
      0,
      100
    ),
    0
  );
  const rawQpf = entry.precipitation?.qpf?.quantity;
  const precipitationMm =
    typeof rawQpf === "number" && Number.isFinite(rawQpf)
      ? roundTo(clampNonNegative(rawQpf), 2)
      : undefined;
  const uvIndex = roundTo(clampNonNegative(entry.uvIndex, 0), 1);
  const cloudCoverPct =
    typeof entry.cloudCover === "number" && Number.isFinite(entry.cloudCover)
      ? roundTo(clamp(entry.cloudCover, 0, 100), 0)
      : undefined;
  const thunderstormProbPct =
    typeof entry.thunderstormProbability === "number" &&
    Number.isFinite(entry.thunderstormProbability)
      ? roundTo(clamp(entry.thunderstormProbability, 0, 100), 0)
      : undefined;
  const visibilityKm = parseGoogleVisibilityKm(entry);
  const isDay = typeof entry.isDaytime === "boolean" ? entry.isDaytime : undefined;
  const conditionText =
    entry.weatherCondition?.description?.text?.trim() ||
    humanizeWeatherType(entry.weatherCondition?.type);

  return {
    timestampIso: entry.interval?.startTime ?? entry.currentTime ?? fallbackIso,
    temperatureC,
    feelsLikeC,
    feelsLikeShadeC: computeFeelsLikeShade(feelsLikeC, undefined, isDay),
    humidityPct,
    dewPointC,
    windSpeedKmh,
    windGustsKmh,
    windDirectionDeg,
    windCompass,
    pressureHpa,
    pressureMslHpa: pressureHpa,
    precipitationProbPct,
    precipitationMm,
    uvIndex,
    cloudCoverPct,
    visibilityKm,
    isDay,
    thunderstormProbPct,
    conditionText,
  };
}

function formatGoogleDateIso(day: GoogleForecastDayEntry, idx: number): string {
  const d = day.displayDate;
  if (
    d &&
    typeof d.year === "number" &&
    typeof d.month === "number" &&
    typeof d.day === "number"
  ) {
    return `${String(d.year).padStart(4, "0")}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;
  }
  if (day.interval?.startTime) {
    return day.interval.startTime.slice(0, 10);
  }
  return new Date(Date.now() + idx * 86_400_000).toISOString().slice(0, 10);
}

function mapGoogleDailyForecast(
  forecastDays: GoogleForecastDayEntry[] | undefined,
  maxDays: number
): DailyWeatherSlice[] {
  if (!forecastDays || forecastDays.length === 0) {
    return [];
  }

  return forecastDays.slice(0, maxDays).map((day, idx) => {
    const dateIso = formatGoogleDateIso(day, idx);
    // Google Weather omits daytimeForecast in Japan & South Korea, providing fullDayForecast instead
    const primaryPart = day.daytimeForecast ?? day.fullDayForecast ?? day.nighttimeForecast;
    const tempMaxC = roundTo(day.maxTemperature?.degrees ?? 20, 1);
    const tempMinC = roundTo(day.minTemperature?.degrees ?? 10, 1);
    const realFeelMaxC = roundTo(day.feelsLikeMaxTemperature?.degrees ?? tempMaxC, 1);
    const realFeelMinC = roundTo(day.feelsLikeMinTemperature?.degrees ?? tempMinC, 1);
    const condition =
      primaryPart?.weatherCondition?.description?.text?.trim() ||
      humanizeWeatherType(primaryPart?.weatherCondition?.type);

    const precipProbPct = roundTo(
      clamp(primaryPart?.precipitation?.probability?.percent ?? 0, 0, 100),
      0
    );
    const precipMm = roundTo(
      clampNonNegative(primaryPart?.precipitation?.qpf?.quantity, 0),
      1
    );
    const windMaxKmh = roundTo(clampNonNegative(primaryPart?.wind?.speed?.value, 0), 1);
    const gustMaxKmh = roundTo(
      clampNonNegative(primaryPart?.wind?.gust?.value, windMaxKmh * 1.4),
      1
    );
    const windDirectionDominantDeg = normalizeWindDegrees(
      primaryPart?.wind?.direction?.degrees
    );
    const windCompass =
      primaryPart?.wind?.direction?.cardinal?.trim() ||
      degreesToCompass(windDirectionDominantDeg);
    const uvMax = roundTo(clampNonNegative(primaryPart?.uvIndex, 0), 1);

    const sunriseIso = day.sunEvents?.sunriseTime ?? `${dateIso}T06:30:00Z`;
    const sunsetIso = day.sunEvents?.sunsetTime ?? `${dateIso}T17:45:00Z`;
    const sunriseMs = Date.parse(sunriseIso);
    const sunsetMs = Date.parse(sunsetIso);
    const daylightDurationSec =
      Number.isFinite(sunriseMs) && Number.isFinite(sunsetMs) && sunsetMs > sunriseMs
        ? Math.round((sunsetMs - sunriseMs) / 1000)
        : 40500;
    const cloudCoverPct =
      typeof primaryPart?.cloudCover === "number" && Number.isFinite(primaryPart.cloudCover)
        ? clamp(primaryPart.cloudCover, 0, 100)
        : 30;
    const sunshineDurationSec = Math.round(
      daylightDurationSec * (1 - 0.65 * (cloudCoverPct / 100))
    );

    const moon = googleMoonPhaseToLabel(day.moonEvents?.moonPhase);
    const moonriseIso = day.moonEvents?.moonriseTimes?.[0];
    const moonsetIso = day.moonEvents?.moonsetTimes?.[0];

    const weatherCode =
      precipProbPct >= 60 ? 61 : cloudCoverPct >= 75 ? 3 : cloudCoverPct >= 30 ? 2 : 0;

    return {
      dateIso,
      dayLabel: formatDailyLabel(dateIso, idx),
      weatherCode,
      condition,
      tempMaxC,
      tempMinC,
      realFeelMaxC,
      realFeelMinC,
      precipProbPct,
      precipMm,
      windMaxKmh,
      gustMaxKmh,
      windDirectionDominantDeg,
      windCompass,
      uvMax,
      sunriseIso,
      sunsetIso,
      daylightDurationSec,
      sunshineDurationSec,
      moonriseIso: typeof moonriseIso === "string" ? moonriseIso : undefined,
      moonsetIso: typeof moonsetIso === "string" ? moonsetIso : undefined,
      moonPhaseLabel: moon.moonPhaseLabel,
      moonIlluminationPct: moon.moonIlluminationPct,
      thunderstormProbPct:
        typeof primaryPart?.thunderstormProbability === "number"
          ? roundTo(clamp(primaryPart.thunderstormProbability, 0, 100), 0)
          : undefined,
      cloudCoverPct,
    };
  });
}

/**
 * Fetches current weather, 24-hour forecast, and 5-day daily forecast (including astronomy)
 * from Google Maps Platform Weather API.
 * Non-fatal handling of daily lookup keeps partial/hourly-only environments working cleanly.
 */
export async function fetchGoogleWeatherBundle(
  lat: number,
  lon: number,
  apiKey: string
): Promise<WeatherTelemetryBundle | null> {
  const { airQuality, urls } = getServerConfig();

  const currentParams = new URLSearchParams({
    key: apiKey,
    "location.latitude": String(lat),
    "location.longitude": String(lon),
    unitsSystem: "METRIC",
  });
  const hourlyParams = new URLSearchParams({
    key: apiKey,
    "location.latitude": String(lat),
    "location.longitude": String(lon),
    hours: String(airQuality.forecastHours),
    pageSize: String(airQuality.forecastHours),
    unitsSystem: "METRIC",
  });
  const dailyParams = new URLSearchParams({
    key: apiKey,
    "location.latitude": String(lat),
    "location.longitude": String(lon),
    days: String(airQuality.weatherForecastDays),
    pageSize: String(airQuality.weatherForecastDays),
    unitsSystem: "METRIC",
  });

  try {
    const [currentRes, hourlyRes, dailyRes] = await Promise.all([
      fetch(`${urls.googleWeatherCurrent}?${currentParams.toString()}`, {
        signal: AbortSignal.timeout(airQuality.fetchTimeoutMs),
      }),
      fetch(`${urls.googleWeatherHourly}?${hourlyParams.toString()}`, {
        signal: AbortSignal.timeout(airQuality.fetchTimeoutMs),
      }),
      fetch(`${urls.googleWeatherDaily}?${dailyParams.toString()}`, {
        signal: AbortSignal.timeout(airQuality.fetchTimeoutMs),
      }),
    ]);

    if (!currentRes.ok) {
      logger.warn(
        "google-weather",
        `Current weather lookup failed with HTTP ${currentRes.status}`
      );
      return null;
    }

    const nowIso = new Date().toISOString();
    const currentJson = (await currentRes.json()) as GoogleWeatherEntry;
    const currentSlice = mapGoogleEntryToSlice(currentJson, nowIso);
    if (!currentSlice) {
      logger.warn("google-weather", "Google Weather returned missing temperature fields");
      return null;
    }

    const hourlyJson: GoogleForecastHoursResponse = hourlyRes.ok
      ? ((await hourlyRes.json()) as GoogleForecastHoursResponse)
      : { forecastHours: [] };

    const hourly: HourlyWeatherSlice[] = [];
    for (let i = 0; i < (hourlyJson.forecastHours ?? []).length; i += 1) {
      const item = hourlyJson.forecastHours?.[i];
      if (!item) continue;
      const fallbackIso = new Date(Date.now() + i * 3600_000).toISOString();
      const mapped = mapGoogleEntryToSlice(item, fallbackIso);
      if (mapped) {
        hourly.push(mapped);
      }
    }

    if (hourly.length === 0) {
      hourly.push(currentSlice);
    }

    let daily: DailyWeatherSlice[] = [];
    if (dailyRes.ok) {
      try {
        const dailyJson = (await dailyRes.json()) as GoogleForecastDaysResponse;
        daily = mapGoogleDailyForecast(
          dailyJson.forecastDays,
          airQuality.weatherForecastDays
        );
      } catch (err) {
        logger.warn("google-weather", "Failed to parse Google Weather daily response", err);
      }
    }

    const dewPointC =
      currentSlice.dewPointC ??
      computeDewPointC(currentSlice.temperatureC, currentSlice.humidityPct);
    const indoor = computeIndoorHumidityEstimate(dewPointC);
    const pressureTendency = computePressureTendency(
      currentSlice.pressureHpa,
      hourly[0]?.pressureHpa ?? currentSlice.pressureHpa
    );
    const cloudCeilingM = computeCloudCeilingM(
      currentSlice.temperatureC,
      dewPointC,
      currentSlice.cloudCoverPct !== undefined ? currentSlice.cloudCoverPct * 0.6 : undefined,
      currentSlice.cloudCoverPct !== undefined ? currentSlice.cloudCoverPct * 0.4 : undefined
    );
    const solarBrightnessIndex = computeSolarBrightnessIndex(
      undefined,
      currentSlice.cloudCoverPct,
      currentSlice.isDay
    );
    const uvIndexMax =
      daily[0]?.uvMax ??
      roundTo(Math.max(...hourly.map((h) => h.uvIndex), currentSlice.uvIndex), 1);

    const day0 = daily[0];
    const astronomy: AstronomyMetrics | undefined = day0
      ? {
          sunriseIso: day0.sunriseIso,
          sunsetIso: day0.sunsetIso,
          daylightDurationSec: day0.daylightDurationSec,
          sunshineDurationSec: day0.sunshineDurationSec,
          moonriseIso: day0.moonriseIso,
          moonsetIso: day0.moonsetIso,
          moonPhaseLabel: day0.moonPhaseLabel,
          moonIlluminationPct: day0.moonIlluminationPct,
        }
      : undefined;

    return {
      current: {
        temperatureC: currentSlice.temperatureC,
        feelsLikeC: currentSlice.feelsLikeC,
        feelsLikeShadeC: currentSlice.feelsLikeShadeC,
        humidityPct: currentSlice.humidityPct,
        dewPointC,
        indoorHumidityEstPct: indoor.indoorHumidityEstPct,
        indoorComfortLabel: indoor.indoorComfortLabel,
        windSpeedKmh: currentSlice.windSpeedKmh,
        windGustsKmh: currentSlice.windGustsKmh,
        windDirectionDeg: currentSlice.windDirectionDeg,
        windCompass: currentSlice.windCompass,
        pressureHpa: currentSlice.pressureHpa,
        pressureTendency,
        precipitationProbPct: currentSlice.precipitationProbPct,
        uvIndex: currentSlice.uvIndex,
        uvIndexMax,
        cloudCoverPct: currentSlice.cloudCoverPct,
        visibilityKm: currentSlice.visibilityKm,
        cloudCeilingM,
        solarBrightnessIndex,
        conditionText: currentSlice.conditionText,
        weatherSource: "google-weather",
      },
      hourly,
      daily: daily.length > 0 ? daily : undefined,
      astronomy,
    };
  } catch (error) {
    logger.warn("google-weather", "Google Weather lookup failed", error);
    return null;
  }
}
