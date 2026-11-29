import { BoundedTtlMap } from "@/server/cache/bounded-ttl-cache";
import type { WeatherTelemetryBundle } from "./types";

interface WeatherCacheEntry {
  value: WeatherTelemetryBundle;
  expiresAt: number;
}

const MAX_WEATHER_CACHE_ENTRIES = 250;

const globalForWeatherCache = globalThis as typeof globalThis & {
  __vayuGuardWeatherCache?: BoundedTtlMap<string, WeatherCacheEntry>;
};

export function getWeatherCache(): BoundedTtlMap<string, WeatherCacheEntry> {
  if (!globalForWeatherCache.__vayuGuardWeatherCache) {
    globalForWeatherCache.__vayuGuardWeatherCache = new BoundedTtlMap(
      MAX_WEATHER_CACHE_ENTRIES
    );
  }
  return globalForWeatherCache.__vayuGuardWeatherCache;
}

/**
 * Clears the in-memory weather TTL cache (primarily for isolated tests).
 */
export function clearWeatherCacheForTests(): void {
  getWeatherCache().clear();
}
