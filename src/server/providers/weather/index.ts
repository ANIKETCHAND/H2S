import { getServerConfig } from "@/config/server.config";
import { fetchGoogleWeatherBundle } from "./google-weather.provider";
import { fetchOpenMeteoWeatherBundle } from "./open-meteo-weather.provider";
import type { WeatherTelemetryBundle } from "./types";
import { clearWeatherCacheForTests, getWeatherCache } from "./weather-cache";
import { buildDeterministicWeatherBundle } from "./weather-utils";

export * from "./types";
export * from "./weather-utils";
export { clearWeatherCacheForTests, getWeatherCache };
export { fetchGoogleWeatherBundle, fetchOpenMeteoWeatherBundle };

/**
 * Fetches live weather telemetry (Google Weather API when `GOOGLE_MAPS_API_KEY` is set,
 * otherwise zero-key Open-Meteo Weather, with deterministic seasonal fallback if offline)
 * cached by `lat/lon` for 15 minutes.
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

  let bundle: WeatherTelemetryBundle | null = null;
  if (airQuality.googleMapsApiKey) {
    bundle = await fetchGoogleWeatherBundle(lat, lon, airQuality.googleMapsApiKey);
  }

  if (!bundle) {
    bundle = await fetchOpenMeteoWeatherBundle(lat, lon);
  }

  if (!bundle) {
    bundle = buildDeterministicWeatherBundle(lat, lon, airQuality.forecastHours);
  }

  cache.set(cacheKey, {
    value: bundle,
    expiresAt: Date.now() + airQuality.cacheTtlMs,
  });

  return bundle;
}
