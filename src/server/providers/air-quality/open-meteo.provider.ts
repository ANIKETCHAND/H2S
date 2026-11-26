import { getServerConfig } from "@/config/server.config";
import { logger } from "@/server/logging/logger";
import type { PollutantMetrics } from "@/types/contracts";
import { extractHourOfDay, formatHourLabel } from "@/utils/date";
import { clampNonNegative, roundTo } from "@/utils/math";
import type {
  CachedTelemetry,
  GeocodedLocation,
  HourlyTelemetrySlice,
  OpenMeteoWeatherHourly,
} from "./types";

export function findCurrentHourIndex(times: string[], utcOffsetSeconds: number): number {
  if (times.length === 0) return 0;
  const localNowMs = Date.now() + utcOffsetSeconds * 1000;
  const localHourPrefix = new Date(localNowMs).toISOString().slice(0, 13);
  const exactIdx = times.findIndex((t) => t.startsWith(localHourPrefix));
  return exactIdx >= 0 ? exactIdx : 0;
}

/**
 * Fetches hourly boundary-layer meteorology (temperature, wind speed, mixing height)
 * from Open-Meteo Forecast API.
 */
export async function fetchOpenMeteoWeather(
  lat: number,
  lon: number
): Promise<OpenMeteoWeatherHourly | null> {
  const { airQuality, urls } = getServerConfig();
  const weatherUrl = `${urls.openMeteoWeather}?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,wind_speed_10m,boundary_layer_height&timezone=auto&forecast_days=${airQuality.forecastDays}`;

  try {
    const res = await fetch(weatherUrl, {
      signal: AbortSignal.timeout(airQuality.fetchTimeoutMs),
    });
    if (!res.ok) {
      logger.warn("open-meteo-weather", `HTTP ${res.status} fetching weather`);
      return null;
    }
    const data = (await res.json()) as {
      utc_offset_seconds?: number;
      hourly?: OpenMeteoWeatherHourly;
    };
    if (!data.hourly) {
      return null;
    }
    return {
      ...data.hourly,
      utc_offset_seconds: data.utc_offset_seconds,
    };
  } catch (error) {
    logger.warn("open-meteo-weather", "Failed to fetch weather meteorology", error);
    return null;
  }
}

/**
 * Fetches hourly air quality concentrations and boundary-layer meteorology from Open-Meteo.
 */
export async function fetchOpenMeteoTelemetry(
  loc: GeocodedLocation
): Promise<CachedTelemetry> {
  const { airQuality, urls } = getServerConfig();
  const aqUrl = `${urls.openMeteoAirQuality}?latitude=${loc.lat}&longitude=${loc.lon}&hourly=pm2_5,pm10,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide,us_aqi,european_aqi&timezone=auto&forecast_days=${airQuality.forecastDays}`;

  const [aqRes, weatherHourly] = await Promise.all([
    fetch(aqUrl, { signal: AbortSignal.timeout(airQuality.fetchTimeoutMs) }),
    fetchOpenMeteoWeather(loc.lat, loc.lon),
  ]);

  if (!aqRes.ok) {
    throw new Error(`Open-Meteo Air Quality HTTP ${aqRes.status}`);
  }

  const aqJson = (await aqRes.json()) as {
    utc_offset_seconds?: number;
    hourly?: {
      time?: string[];
      pm2_5?: Array<number | null>;
      pm10?: Array<number | null>;
      nitrogen_dioxide?: Array<number | null>;
      ozone?: Array<number | null>;
      sulphur_dioxide?: Array<number | null>;
      carbon_monoxide?: Array<number | null>;
    };
  };

  const weatherByTime = new Map<
    string,
    { temp?: number; wind?: number; blh?: number }
  >();
  const weatherTimes = weatherHourly?.time ?? [];
  for (let k = 0; k < weatherTimes.length; k += 1) {
    const wt = weatherTimes[k];
    if (!wt) continue;
    const tVal = weatherHourly?.temperature_2m?.[k];
    const wVal = weatherHourly?.wind_speed_10m?.[k];
    const bVal = weatherHourly?.boundary_layer_height?.[k];
    weatherByTime.set(wt, {
      temp: typeof tVal === "number" && Number.isFinite(tVal) ? tVal : undefined,
      wind:
        typeof wVal === "number" && Number.isFinite(wVal)
          ? Math.max(0, wVal)
          : undefined,
      blh:
        typeof bVal === "number" && Number.isFinite(bVal)
          ? Math.max(0, bVal)
          : undefined,
    });
  }

  const times = aqJson.hourly?.time ?? [];
  if (times.length === 0) {
    throw new Error("Open-Meteo returned empty hourly time series.");
  }

  const startIndex = findCurrentHourIndex(times, aqJson.utc_offset_seconds ?? 0);
  const endIndex = Math.min(times.length, startIndex + airQuality.forecastHours);
  const slices: HourlyTelemetrySlice[] = [];

  for (let i = startIndex; i < endIndex; i += 1) {
    const rawTime = times[i] ?? new Date(Date.now() + i * 3600_000).toISOString();
    const hourOfDay = extractHourOfDay(rawTime, i % 24);
    const pollutants: PollutantMetrics = {
      pm25: roundTo(clampNonNegative(aqJson.hourly?.pm2_5?.[i]), 1),
      pm10: roundTo(clampNonNegative(aqJson.hourly?.pm10?.[i]), 1),
      no2: roundTo(clampNonNegative(aqJson.hourly?.nitrogen_dioxide?.[i]), 1),
      o3: roundTo(clampNonNegative(aqJson.hourly?.ozone?.[i]), 1),
      so2: roundTo(clampNonNegative(aqJson.hourly?.sulphur_dioxide?.[i]), 1),
      co: roundTo(clampNonNegative(aqJson.hourly?.carbon_monoxide?.[i]), 1),
    };

    const weatherSlice = weatherByTime.get(rawTime);

    slices.push({
      timestampIso: rawTime,
      hourLabel: formatHourLabel(rawTime, hourOfDay),
      hourOfDay,
      pollutants,
      temperatureC: weatherSlice?.temp,
      windSpeedKmh: weatherSlice?.wind,
      boundaryLayerHeightM: weatherSlice?.blh,
    });
  }

  return {
    city: loc.city,
    country: loc.country,
    lat: loc.lat,
    lon: loc.lon,
    observedAtIso: new Date().toISOString(),
    source: "open-meteo",
    slices,
  };
}
