import { getServerConfig } from "@/config/server.config";
import { logger } from "@/server/logging/logger";
import { clamp, clampNonNegative, roundTo } from "@/utils/math";
import type { HourlyWeatherSlice, WeatherTelemetryBundle } from "./types";
import { degreesToCompass, normalizeWindDegrees } from "./weather-utils";

interface GoogleWeatherEntry {
  currentTime?: string;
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
  relativeHumidity?: number;
  uvIndex?: number;
  precipitation?: {
    probability?: {
      percent?: number;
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
    direction?: {
      degrees?: number;
      cardinal?: string;
    };
  };
}

interface GoogleForecastHoursResponse {
  forecastHours?: GoogleWeatherEntry[];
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
  const windSpeedKmh = roundTo(clampNonNegative(entry.wind?.speed?.value, 0), 1);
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
  const uvIndex = roundTo(clampNonNegative(entry.uvIndex, 0), 1);
  const conditionText =
    entry.weatherCondition?.description?.text?.trim() ||
    humanizeWeatherType(entry.weatherCondition?.type);

  return {
    timestampIso: entry.interval?.startTime ?? entry.currentTime ?? fallbackIso,
    temperatureC,
    feelsLikeC,
    humidityPct,
    windSpeedKmh,
    windDirectionDeg,
    windCompass,
    pressureHpa,
    precipitationProbPct,
    uvIndex,
    conditionText,
  };
}

/**
 * Fetches current weather and 24-hour forecast from Google Maps Platform Weather API.
 * Returns `null` if Google Weather is unavailable or returns an unexpected payload.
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

  try {
    const [currentRes, hourlyRes] = await Promise.all([
      fetch(`${urls.googleWeatherCurrent}?${currentParams.toString()}`, {
        signal: AbortSignal.timeout(airQuality.fetchTimeoutMs),
      }),
      fetch(`${urls.googleWeatherHourly}?${hourlyParams.toString()}`, {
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

    return {
      current: {
        temperatureC: currentSlice.temperatureC,
        feelsLikeC: currentSlice.feelsLikeC,
        humidityPct: currentSlice.humidityPct,
        windSpeedKmh: currentSlice.windSpeedKmh,
        windDirectionDeg: currentSlice.windDirectionDeg,
        windCompass: currentSlice.windCompass,
        pressureHpa: currentSlice.pressureHpa,
        precipitationProbPct: currentSlice.precipitationProbPct,
        uvIndex: currentSlice.uvIndex,
        conditionText: currentSlice.conditionText,
        weatherSource: "google-weather",
      },
      hourly,
    };
  } catch (error) {
    logger.warn("google-weather", "Google Weather lookup failed", error);
    return null;
  }
}
