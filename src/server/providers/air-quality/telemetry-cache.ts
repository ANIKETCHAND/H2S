import { clearWeatherCacheForTests } from "@/server/providers/weather";
import type { CachedTelemetry, GeocodedLocation } from "./types";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const globalForAqCache = globalThis as typeof globalThis & {
  __vayuGuardGeocodeCache?: Map<string, CacheEntry<GeocodedLocation>>;
  __vayuGuardTelemetryCache?: Map<string, CacheEntry<CachedTelemetry>>;
};

export function getGeocodeCache(): Map<string, CacheEntry<GeocodedLocation>> {
  if (!globalForAqCache.__vayuGuardGeocodeCache) {
    globalForAqCache.__vayuGuardGeocodeCache = new Map();
  }
  return globalForAqCache.__vayuGuardGeocodeCache;
}

export function getTelemetryCache(): Map<string, CacheEntry<CachedTelemetry>> {
  if (!globalForAqCache.__vayuGuardTelemetryCache) {
    globalForAqCache.__vayuGuardTelemetryCache = new Map();
  }
  return globalForAqCache.__vayuGuardTelemetryCache;
}

/**
 * Clears in-memory geocoding, air-quality, and weather TTL caches (primarily for isolated tests).
 */
export function clearAirQualityCachesForTests(): void {
  getGeocodeCache().clear();
  getTelemetryCache().clear();
  clearWeatherCacheForTests();
}
