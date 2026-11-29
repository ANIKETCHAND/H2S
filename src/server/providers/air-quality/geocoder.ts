import { KNOWN_OFFLINE_CITIES, getServerConfig } from "@/config/server.config";
import { CityNotFoundError } from "@/errors";
import { logger } from "@/server/logging/logger";
import { sanitizeCityQuery } from "@/server/security/input-sanitizer";
import { getGeocodeCache, getInFlightGeocodeMap } from "./telemetry-cache";
import type { GeocodedLocation } from "./types";

async function geocodeWithGoogle(
  city: string,
  apiKey: string,
  googleGeocodingUrl: string,
  timeoutMs: number
): Promise<GeocodedLocation | null> {
  const url = `${googleGeocodingUrl}?address=${encodeURIComponent(
    city
  )}&key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    logger.warn("geocode-google", `HTTP ${response.status} from Google Geocoding API`);
    return null;
  }

  const data = (await response.json()) as {
    status?: string;
    results?: Array<{
      formatted_address?: string;
      geometry?: { location?: { lat?: number; lng?: number } };
      address_components?: Array<{ long_name?: string; types?: string[] }>;
    }>;
  };

  if (data.status === "ZERO_RESULTS") {
    throw new CityNotFoundError(
      `City "${city}" was not found. Please check the spelling or try a major city.`
    );
  }

  if (data.status !== "OK" || !data.results || data.results.length === 0) {
    return null;
  }

  const top = data.results[0];
  const lat = top?.geometry?.location?.lat;
  const lon = top?.geometry?.location?.lng;
  if (typeof lat !== "number" || typeof lon !== "number") {
    return null;
  }

  const components = top?.address_components ?? [];
  const locality =
    components.find((c) => c.types?.includes("locality"))?.long_name ??
    components.find((c) => c.types?.includes("administrative_area_level_1"))
      ?.long_name ??
    city;
  const country =
    components.find((c) => c.types?.includes("country"))?.long_name ?? "Unknown";

  return { city: locality, country, lat, lon };
}

async function geocodeWithOpenMeteo(
  city: string,
  openMeteoGeocodingUrl: string,
  timeoutMs: number
): Promise<GeocodedLocation> {
  const queryParts = city
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const searchName = queryParts[0] ?? city;
  const countryHint = queryParts[1]?.toLowerCase();

  const fetchResults = async (query: string) => {
    const url = `${openMeteoGeocodingUrl}?name=${encodeURIComponent(
      query
    )}&count=5&language=en&format=json`;
    const response = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      throw new Error(`Open-Meteo geocoding HTTP ${response.status}`);
    }
    const data = (await response.json()) as {
      results?: Array<{
        name?: string;
        country?: string;
        latitude?: number;
        longitude?: number;
      }>;
    };
    return data.results ?? [];
  };

  let results = await fetchResults(city);
  if (results.length === 0 && countryHint && searchName !== city) {
    results = await fetchResults(searchName);
  }

  const matched =
    (countryHint
      ? results.find((r) => (r.country ?? "").toLowerCase().includes(countryHint))
      : undefined) ?? results[0];

  if (
    !matched ||
    typeof matched.latitude !== "number" ||
    typeof matched.longitude !== "number"
  ) {
    throw new CityNotFoundError(
      `City "${city}" was not found. Please check spelling or try a nearby major city.`
    );
  }

  return {
    city: matched.name ?? searchName,
    country: matched.country ?? "Unknown",
    lat: matched.latitude,
    lon: matched.longitude,
  };
}

/**
 * Resolves a sanitized city name to coordinates using Google Geocoding (if configured),
 * Open-Meteo Geocoding, or the offline fallback city directory.
 * @throws {ValidationError} When the city query is malformed.
 * @throws {CityNotFoundError} When no matching city is found.
 */
export async function resolveCityLocation(rawCity: string): Promise<GeocodedLocation> {
  const cleanCity = sanitizeCityQuery(rawCity);
  const cacheKey = cleanCity.toLowerCase();
  const cache = getGeocodeCache();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const inFlightMap = getInFlightGeocodeMap();
  const existing = inFlightMap.get(cacheKey);
  if (existing) {
    return existing;
  }

  const promise = (async (): Promise<GeocodedLocation> => {
    const { airQuality, urls } = getServerConfig();
    let resolved: GeocodedLocation | null = null;

    if (airQuality.googleMapsApiKey) {
      try {
        resolved = await geocodeWithGoogle(
          cleanCity,
          airQuality.googleMapsApiKey,
          urls.googleGeocoding,
          airQuality.fetchTimeoutMs
        );
      } catch (error) {
        if (error instanceof CityNotFoundError) {
          throw error;
        }
        logger.warn("geocode-google", "Falling back to Open-Meteo geocoding", error);
      }
    }

    if (!resolved) {
      try {
        resolved = await geocodeWithOpenMeteo(
          cleanCity,
          urls.openMeteoGeocoding,
          airQuality.fetchTimeoutMs
        );
      } catch (error) {
        if (error instanceof CityNotFoundError) {
          throw error;
        }
        const searchBase = (cleanCity.split(",")[0] ?? "").trim().toLowerCase();
        const offlineKnown =
          KNOWN_OFFLINE_CITIES[cacheKey] ?? KNOWN_OFFLINE_CITIES[searchBase];
        if (!offlineKnown) {
          throw new CityNotFoundError(
            `City "${cleanCity}" could not be geocoded right now.`
          );
        }
        logger.warn("geocode-open-meteo", `Using offline coordinates for "${cleanCity}"`, error);
        resolved = offlineKnown;
      }
    }

    cache.set(cacheKey, {
      value: resolved,
      expiresAt: Date.now() + airQuality.cacheTtlMs,
    });

    return resolved;
  })().finally(() => {
    if (inFlightMap.get(cacheKey) === promise) {
      inFlightMap.delete(cacheKey);
    }
  });

  inFlightMap.set(cacheKey, promise);
  return promise;
}

/**
 * Resolves display metadata (`city`, `country`) for coordinate-based lookups
 * from active geocode cache entries or the offline city directory.
 */
export function lookupLocationMetadata(
  lat: number,
  lon: number,
  cityHint?: string
): { city?: string; country?: string } {
  const hintKey = cityHint?.trim().toLowerCase();
  const geocodeCache = getGeocodeCache();

  if (hintKey) {
    const cachedByCity = geocodeCache.get(hintKey);
    if (cachedByCity && cachedByCity.expiresAt > Date.now()) {
      return { city: cachedByCity.value.city, country: cachedByCity.value.country };
    }
    const knownByCity = KNOWN_OFFLINE_CITIES[hintKey];
    if (knownByCity) {
      return { city: knownByCity.city, country: knownByCity.country };
    }
  }

  const roundedLat = lat.toFixed(2);
  const roundedLon = lon.toFixed(2);
  for (const entry of geocodeCache.values()) {
    if (
      entry.expiresAt > Date.now() &&
      entry.value.lat.toFixed(2) === roundedLat &&
      entry.value.lon.toFixed(2) === roundedLon
    ) {
      return { city: entry.value.city, country: entry.value.country };
    }
  }

  for (const known of Object.values(KNOWN_OFFLINE_CITIES)) {
    if (known.lat.toFixed(2) === roundedLat && known.lon.toFixed(2) === roundedLon) {
      return { city: known.city, country: known.country };
    }
  }

  return {};
}
