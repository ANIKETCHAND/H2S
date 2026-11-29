import { BoundedTtlMap } from "@/server/cache/bounded-ttl-cache";
import type { WeatherTelemetryBundle } from "./types";

interface WeatherCacheEntry {
  value: WeatherTelemetryBundle;
  expiresAt: number;
}

const MAX_WEATHER_CACHE_ENTRIES = 250;

const globalForWeatherCache = globalThis as typeof globalThis & {
  __vayuGuardWeatherCache?: BoundedTtlMap<string, WeatherCacheEntry>;
  __vayuGuardInFlightWeather?: Map<string, Promise<WeatherTelemetryBundle>>;
  __vayuGuardInFlightOpenMeteoWeather?: Map<string, Promise<WeatherTelemetryBundle | null>>;
};

export function getWeatherCache(): BoundedTtlMap<string, WeatherCacheEntry> {
  if (!globalForWeatherCache.__vayuGuardWeatherCache) {
    globalForWeatherCache.__vayuGuardWeatherCache = new BoundedTtlMap(
      MAX_WEATHER_CACHE_ENTRIES
    );
  }
  return globalForWeatherCache.__vayuGuardWeatherCache;
}

export function getInFlightWeatherMap(): Map<string, Promise<WeatherTelemetryBundle>> {
  if (!globalForWeatherCache.__vayuGuardInFlightWeather) {
    globalForWeatherCache.__vayuGuardInFlightWeather = new Map();
  }
  return globalForWeatherCache.__vayuGuardInFlightWeather;
}

export function getInFlightOpenMeteoWeatherMap(): Map<
  string,
  Promise<WeatherTelemetryBundle | null>
> {
  if (!globalForWeatherCache.__vayuGuardInFlightOpenMeteoWeather) {
    globalForWeatherCache.__vayuGuardInFlightOpenMeteoWeather = new Map();
  }
  return globalForWeatherCache.__vayuGuardInFlightOpenMeteoWeather;
}

/**
 * Clears the in-memory weather TTL cache (primarily for isolated tests).
 */
export function clearWeatherCacheForTests(): void {
  getWeatherCache().clear();
  getInFlightWeatherMap().clear();
  getInFlightOpenMeteoWeatherMap().clear();
}
