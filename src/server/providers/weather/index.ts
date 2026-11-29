import { getServerConfig } from "@/config/server.config";
import { fetchGoogleWeatherBundle } from "./google-weather.provider";
import { fetchOpenMeteoWeatherBundle } from "./open-meteo-weather.provider";
import type { WeatherTelemetryBundle } from "./types";
import {
  clearWeatherCacheForTests,
  getInFlightOpenMeteoWeatherMap,
  getInFlightWeatherMap,
  getWeatherCache,
} from "./weather-cache";
import { buildDeterministicWeatherBundle } from "./weather-utils";

export * from "./types";
export * from "./weather-utils";
export { clearWeatherCacheForTests, getWeatherCache };
export { fetchGoogleWeatherBundle, fetchOpenMeteoWeatherBundle };

/**
 * Fetches Open-Meteo weather telemetry with single-flight coalescing and caching
 * so parallel Google Weather + BLH calls share any fallback Open-Meteo request cleanly.
 */
export async function getOpenMeteoWeatherTelemetry(
  lat: number,
  lon: number
): Promise<WeatherTelemetryBundle | null> {
  const { airQuality } = getServerConfig();
  const openMeteoCacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}:o`;
  const cache = getWeatherCache();
  const cached = cache.get(openMeteoCacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const inFlightMap = getInFlightOpenMeteoWeatherMap();
  const existing = inFlightMap.get(openMeteoCacheKey);
  if (existing) {
    return existing;
  }

  const promise = fetchOpenMeteoWeatherBundle(lat, lon)
    .then((bundle) => {
      if (bundle) {
        cache.set(openMeteoCacheKey, {
          value: bundle,
          expiresAt: Date.now() + airQuality.cacheTtlMs,
        });
      }
      return bundle;
    })
    .finally(() => {
      if (inFlightMap.get(openMeteoCacheKey) === promise) {
        inFlightMap.delete(openMeteoCacheKey);
      }
    });

  inFlightMap.set(openMeteoCacheKey, promise);
  return promise;
}

/**
 * Fetches live weather telemetry (Google Weather API when `GOOGLE_MAPS_API_KEY` is set,
 * otherwise zero-key Open-Meteo Weather, with deterministic seasonal fallback if offline)
 * cached by `lat/lon` for 15 minutes with single-flight promise coalescing.
 */
export async function getWeatherTelemetry(
  lat: number,
  lon: number
): Promise<WeatherTelemetryBundle> {
  const { airQuality } = getServerConfig();
  const modeKey = airQuality.googleMapsApiKey ? "g" : "o";
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}:${modeKey}`;
  const cache = getWeatherCache();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const inFlightMap = getInFlightWeatherMap();
  const existing = inFlightMap.get(cacheKey);
  if (existing) {
    return existing;
  }

  const promise = (async (): Promise<WeatherTelemetryBundle> => {
    let bundle: WeatherTelemetryBundle | null = null;
    if (airQuality.googleMapsApiKey) {
      bundle = await fetchGoogleWeatherBundle(lat, lon, airQuality.googleMapsApiKey);
    }

    if (!bundle) {
      bundle = await getOpenMeteoWeatherTelemetry(lat, lon);
    }

    if (!bundle) {
      bundle = buildDeterministicWeatherBundle(lat, lon, airQuality.forecastHours);
    }

    cache.set(cacheKey, {
      value: bundle,
      expiresAt: Date.now() + airQuality.cacheTtlMs,
    });

    return bundle;
  })().finally(() => {
    if (inFlightMap.get(cacheKey) === promise) {
      inFlightMap.delete(cacheKey);
    }
  });

  inFlightMap.set(cacheKey, promise);
  return promise;
}
