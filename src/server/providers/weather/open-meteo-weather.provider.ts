import { getServerConfig } from "@/config/server.config";
import { logger } from "@/server/logging/logger";
import { clamp, clampNonNegative, roundTo } from "@/utils/math";
import type { HourlyWeatherSlice, WeatherTelemetryBundle } from "./types";
import {
  degreesToCompass,
  findCurrentHourIndex,
  normalizeWindDegrees,
  wmoWeatherCodeToText,
} from "./weather-utils";

interface OpenMeteoWeatherResponse {
  utc_offset_seconds?: number;
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    apparent_temperature?: Array<number | null>;
    relative_humidity_2m?: Array<number | null>;
    wind_speed_10m?: Array<number | null>;
    wind_direction_10m?: Array<number | null>;
    surface_pressure?: Array<number | null>;
    precipitation_probability?: Array<number | null>;
    uv_index?: Array<number | null>;
    weather_code?: Array<number | null>;
    boundary_layer_height?: Array<number | null>;
  };
}

function finiteOrFallback(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/**
 * Fetches hourly weather and boundary-layer meteorology from the zero-key Open-Meteo Forecast API.
 */
export async function fetchOpenMeteoWeatherBundle(
  lat: number,
  lon: number
): Promise<WeatherTelemetryBundle | null> {
  const { airQuality, urls } = getServerConfig();
  const hourlyParams = [
    "temperature_2m",
    "apparent_temperature",
    "relative_humidity_2m",
    "wind_speed_10m",
    "wind_direction_10m",
    "surface_pressure",
    "precipitation_probability",
    "uv_index",
    "weather_code",
    "boundary_layer_height",
  ].join(",");

  const weatherUrl = `${urls.openMeteoWeather}?latitude=${lat}&longitude=${lon}&hourly=${hourlyParams}&timezone=auto&forecast_days=${airQuality.forecastDays}`;

  try {
    const res = await fetch(weatherUrl, {
      signal: AbortSignal.timeout(airQuality.fetchTimeoutMs),
    });
    if (!res.ok) {
      logger.warn("open-meteo-weather", `HTTP ${res.status} fetching weather`);
      return null;
    }

    const data = (await res.json()) as OpenMeteoWeatherResponse;
    const hourlyRaw = data.hourly;
    const times = hourlyRaw?.time ?? [];
    if (!hourlyRaw || times.length === 0) {
      return null;
    }

    const hourly: HourlyWeatherSlice[] = times.map((timestampIso, idx) => {
      const temperatureC = roundTo(
        finiteOrFallback(hourlyRaw.temperature_2m?.[idx], 16),
        1
      );
      const feelsLikeC = roundTo(
        finiteOrFallback(hourlyRaw.apparent_temperature?.[idx], temperatureC),
        1
      );
      const humidityPct = roundTo(
        clamp(finiteOrFallback(hourlyRaw.relative_humidity_2m?.[idx], 55), 0, 100),
        0
      );
      const windSpeedKmh = roundTo(
        clampNonNegative(hourlyRaw.wind_speed_10m?.[idx], 6),
        1
      );
      const windDirectionDeg = normalizeWindDegrees(hourlyRaw.wind_direction_10m?.[idx]);
      const pressureHpa = roundTo(
        clampNonNegative(hourlyRaw.surface_pressure?.[idx], 1013),
        1
      );
      const precipitationProbPct = roundTo(
        clamp(finiteOrFallback(hourlyRaw.precipitation_probability?.[idx], 0), 0, 100),
        0
      );
      const uvIndex = roundTo(clampNonNegative(hourlyRaw.uv_index?.[idx], 1), 1);
      const conditionText = wmoWeatherCodeToText(hourlyRaw.weather_code?.[idx]);
      const rawBlh = hourlyRaw.boundary_layer_height?.[idx];
      const boundaryLayerHeightM =
        typeof rawBlh === "number" && Number.isFinite(rawBlh)
          ? clampNonNegative(rawBlh)
          : undefined;

      return {
        timestampIso,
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
      };
    });

    const currentIdx = findCurrentHourIndex(times, data.utc_offset_seconds ?? 0);
    const currentSlice = hourly[currentIdx] ?? hourly[0];
    if (!currentSlice) {
      return null;
    }

    return {
      utcOffsetSeconds: data.utc_offset_seconds,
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
        weatherSource: "open-meteo",
      },
      hourly,
    };
  } catch (error) {
    logger.warn("open-meteo-weather", "Failed to fetch weather meteorology", error);
    return null;
  }
}
