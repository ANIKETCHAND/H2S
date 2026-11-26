import { getServerConfig } from "@/config/server.config";
import {
  findCurrentHourIndex,
  getWeatherTelemetry,
  type HourlyWeatherSlice,
} from "@/server/providers/weather";
import type { PollutantMetrics } from "@/types/contracts";
import { extractHourOfDay, formatHourLabel } from "@/utils/date";
import { clampNonNegative, roundTo } from "@/utils/math";
import type { CachedTelemetry, GeocodedLocation, HourlyTelemetrySlice } from "./types";

/**
 * Fetches hourly air quality concentrations and atmospheric weather telemetry
 * from Open-Meteo (and unified Weather provider).
 */
export async function fetchOpenMeteoTelemetry(
  loc: GeocodedLocation
): Promise<CachedTelemetry> {
  const { airQuality, urls } = getServerConfig();
  const aqUrl = `${urls.openMeteoAirQuality}?latitude=${loc.lat}&longitude=${loc.lon}&hourly=pm2_5,pm10,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide,us_aqi,european_aqi&timezone=auto&forecast_days=${airQuality.forecastDays}`;

  const [aqRes, weatherBundle] = await Promise.all([
    fetch(aqUrl, { signal: AbortSignal.timeout(airQuality.fetchTimeoutMs) }),
    getWeatherTelemetry(loc.lat, loc.lon),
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

  const weatherByTime = new Map<string, HourlyWeatherSlice>();
  for (const slice of weatherBundle.hourly) {
    weatherByTime.set(slice.timestampIso, slice);
    weatherByTime.set(slice.timestampIso.slice(0, 13), slice);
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

    const weatherSlice =
      weatherByTime.get(rawTime) ??
      weatherByTime.get(rawTime.slice(0, 13)) ??
      weatherBundle.hourly[i - startIndex];

    slices.push({
      timestampIso: rawTime,
      hourLabel: formatHourLabel(rawTime, hourOfDay),
      hourOfDay,
      pollutants,
      temperatureC: weatherSlice?.temperatureC,
      windSpeedKmh: weatherSlice?.windSpeedKmh,
      boundaryLayerHeightM: weatherSlice?.boundaryLayerHeightM,
      humidityPct: weatherSlice?.humidityPct,
      windDirectionDeg: weatherSlice?.windDirectionDeg,
      conditionText: weatherSlice?.conditionText,
    });
  }

  return {
    city: loc.city,
    country: loc.country,
    lat: loc.lat,
    lon: loc.lon,
    observedAtIso: new Date().toISOString(),
    source: "open-meteo",
    weather: weatherBundle.current,
    slices,
  };
}
