import type { WeatherTelemetryBundle } from "./types";

interface WeatherCacheEntry {
  value: WeatherTelemetryBundle;
  expiresAt: number;
}

const globalForWeatherCache = globalThis as typeof globalThis & {
  __vayuGuardWeatherCache?: Map<string, WeatherCacheEntry>;
};

export function getWeatherCache(): Map<string, WeatherCacheEntry> {
  if (!globalForWeatherCache.__vayuGuardWeatherCache) {
    globalForWeatherCache.__vayuGuardWeatherCache = new Map();
  }
  return globalForWeatherCache.__vayuGuardWeatherCache;
}

/**
 * Clears the in-memory weather TTL cache (primarily for isolated tests).
 */
export function clearWeatherCacheForTests(): void {
  getWeatherCache().clear();
}
