import { BoundedTtlMap } from "@/server/cache/bounded-ttl-cache";
import { clearWeatherCacheForTests } from "@/server/providers/weather";
import type { CachedTelemetry, GeocodedLocation } from "./types";

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 250;

const globalForAqCache = globalThis as typeof globalThis & {
  __vayuGuardGeocodeCache?: BoundedTtlMap<string, CacheEntry<GeocodedLocation>>;
  __vayuGuardTelemetryCache?: BoundedTtlMap<string, CacheEntry<CachedTelemetry>>;
  __vayuGuardInFlightGeocode?: Map<string, Promise<GeocodedLocation>>;
  __vayuGuardInFlightTelemetry?: Map<string, Promise<CachedTelemetry>>;
};

export function getGeocodeCache(): BoundedTtlMap<string, CacheEntry<GeocodedLocation>> {
  if (!globalForAqCache.__vayuGuardGeocodeCache) {
    globalForAqCache.__vayuGuardGeocodeCache = new BoundedTtlMap(MAX_CACHE_ENTRIES);
  }
  return globalForAqCache.__vayuGuardGeocodeCache;
}

export function getTelemetryCache(): BoundedTtlMap<string, CacheEntry<CachedTelemetry>> {
  if (!globalForAqCache.__vayuGuardTelemetryCache) {
    globalForAqCache.__vayuGuardTelemetryCache = new BoundedTtlMap(MAX_CACHE_ENTRIES);
  }
  return globalForAqCache.__vayuGuardTelemetryCache;
}

export function getInFlightGeocodeMap(): Map<string, Promise<GeocodedLocation>> {
  if (!globalForAqCache.__vayuGuardInFlightGeocode) {
    globalForAqCache.__vayuGuardInFlightGeocode = new Map();
  }
  return globalForAqCache.__vayuGuardInFlightGeocode;
}

export function getInFlightTelemetryMap(): Map<string, Promise<CachedTelemetry>> {
  if (!globalForAqCache.__vayuGuardInFlightTelemetry) {
    globalForAqCache.__vayuGuardInFlightTelemetry = new Map();
  }
  return globalForAqCache.__vayuGuardInFlightTelemetry;
}

/**
 * Clears in-memory geocoding, air-quality, and weather TTL caches (primarily for isolated tests).
 */
export function clearAirQualityCachesForTests(): void {
  getGeocodeCache().clear();
  getTelemetryCache().clear();
  getInFlightGeocodeMap().clear();
  getInFlightTelemetryMap().clear();
  clearWeatherCacheForTests();
}
