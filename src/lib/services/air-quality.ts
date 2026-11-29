import { getServerConfig } from "@/config/server.config";
import { saveAirQualitySnapshot } from "@/db/repositories";
import { CityNotFoundError, ValidationError } from "@/errors";
import { logger } from "@/server/logging/logger";
import {
  buildAirQualityReportFromTelemetry,
  buildDeterministicFallbackTelemetry,
  clearAirQualityCachesForTests,
  fetchGoogleAirQualityTelemetry,
  fetchOpenMeteoTelemetry,
  getInFlightTelemetryMap,
  getTelemetryCache,
  lookupLocationMetadata,
  resolveCityLocation,
  type CachedTelemetry,
  type GeocodedLocation,
} from "@/server/providers/air-quality";
import { sanitizeCityQuery } from "@/server/security";
import type {
  AirQualityReport,
  AqiStandard,
  HouseholdProfile,
} from "@/types/contracts";

export { clearAirQualityCachesForTests };

export interface ResolveProfileOrViewedAirQualityParams {
  profile: HouseholdProfile;
  standard?: AqiStandard;
  city?: string;
  lat?: number;
  lon?: number;
}

/**
 * Resolves live air quality grounded in the actively viewed city/coordinates when supplied,
 * falling back cleanly to the active household profile's home coordinates and city label.
 */
export async function resolveProfileOrViewedAirQuality(
  params: ResolveProfileOrViewedAirQualityParams
): Promise<AirQualityReport> {
  const { profile } = params;
  const effectiveStandard: AqiStandard =
    params.standard ?? profile.aqiStandard ?? "US_EPA";
  const requestedCity = params.city?.trim();
  const matchesProfileCoords =
    params.lat !== undefined &&
    params.lon !== undefined &&
    params.lat.toFixed(2) === profile.lat.toFixed(2) &&
    params.lon.toFixed(2) === profile.lon.toFixed(2);
  const matchesProfileCity =
    requestedCity !== undefined &&
    requestedCity.toLowerCase() === profile.city.trim().toLowerCase();

  if (requestedCity || (params.lat !== undefined && params.lon !== undefined)) {
    return getAirQualityReport({
      city: requestedCity,
      lat: params.lat,
      lon: params.lon,
      cityLabel:
        requestedCity || (matchesProfileCoords ? profile.city : undefined),
      countryLabel:
        matchesProfileCity || (!requestedCity && matchesProfileCoords)
          ? profile.country
          : undefined,
      standard: effectiveStandard,
    });
  }

  return getAirQualityReport({
    lat: profile.lat,
    lon: profile.lon,
    cityLabel: profile.city,
    countryLabel: profile.country,
    standard: effectiveStandard,
  });
}

export interface GetAirQualityParams {
  city?: string;
  lat?: number;
  lon?: number;
  cityLabel?: string;
  countryLabel?: string;
  standard?: AqiStandard;
}

/**
 * Fetches or serves cached live air quality & inversion telemetry for a city or coordinates.
 * Uses Google Maps + Air Quality API when `GOOGLE_MAPS_API_KEY` is set, otherwise live
 * zero-key Open-Meteo telemetry, falling back transparently to a seasonal winter-smog
 * estimate only if upstream APIs fail or time out.
 */
export async function getAirQualityReport(
  params: GetAirQualityParams
): Promise<AirQualityReport> {
  const { airQuality } = getServerConfig();
  const standard: AqiStandard = params.standard ?? "US_EPA";
  const rawCityOverride = params.cityLabel?.trim() || params.city?.trim();
  const explicitCity =
    rawCityOverride && rawCityOverride.length > 0
      ? sanitizeCityQuery(rawCityOverride)
      : undefined;
  const rawCountryOverride = params.countryLabel?.trim();
  const explicitCountry =
    rawCountryOverride && rawCountryOverride.length > 0
      ? sanitizeCityQuery(rawCountryOverride)
      : undefined;

  let loc: GeocodedLocation;
  let usedCoordinateMode = false;

  if (params.lat !== undefined && params.lon !== undefined) {
    if (
      !Number.isFinite(params.lat) ||
      !Number.isFinite(params.lon) ||
      params.lat < -90 ||
      params.lat > 90 ||
      params.lon < -180 ||
      params.lon > 180
    ) {
      throw new ValidationError(
        "Latitude must be [-90, 90] and longitude [-180, 180]."
      );
    }

    usedCoordinateMode = true;
    // Use canonical coordinate metadata for shared telemetry caching so ?city= never poisons cache
    const inferred = lookupLocationMetadata(params.lat, params.lon);
    loc = {
      city: inferred.city || `${params.lat.toFixed(2)}, ${params.lon.toFixed(2)}`,
      country: inferred.country || "Coordinates",
      lat: params.lat,
      lon: params.lon,
    };
  } else if (params.city && params.city.trim().length > 0) {
    try {
      loc = await resolveCityLocation(params.city);
    } catch (error) {
      if (error instanceof CityNotFoundError || error instanceof ValidationError) {
        throw error;
      }
      throw new ValidationError(
        error instanceof Error ? error.message : "Invalid city parameter."
      );
    }
  } else {
    throw new ValidationError("Provide either a city name or lat/lon coordinates.");
  }

  const telemetryKey = `${loc.lat.toFixed(2)},${loc.lon.toFixed(2)}`;
  const telemetryCache = getTelemetryCache();
  const inFlightMap = getInFlightTelemetryMap();
  const cachedEntry = telemetryCache.get(telemetryKey);

  let telemetry: CachedTelemetry;
  let shouldPersistSnapshot = false;

  if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
    telemetry = cachedEntry.value;
  } else {
    let inFlight = inFlightMap.get(telemetryKey);
    if (!inFlight) {
      shouldPersistSnapshot = true;
      inFlight = (async (): Promise<CachedTelemetry> => {
        let fetched: CachedTelemetry | null = null;
        if (airQuality.googleMapsApiKey) {
          fetched = await fetchGoogleAirQualityTelemetry(loc, airQuality.googleMapsApiKey);
        }
        if (!fetched) {
          try {
            fetched = await fetchOpenMeteoTelemetry(loc);
          } catch (error) {
            logger.warn(
              "air-quality",
              "Upstream fetch failed, serving deterministic seasonal fallback",
              error
            );
            fetched = buildDeterministicFallbackTelemetry(loc);
          }
        }
        telemetryCache.set(telemetryKey, {
          value: fetched,
          expiresAt: Date.now() + airQuality.cacheTtlMs,
        });
        return fetched;
      })().finally(() => {
        if (inFlightMap.get(telemetryKey) === inFlight) {
          inFlightMap.delete(telemetryKey);
        }
      });
      inFlightMap.set(telemetryKey, inFlight);
    }

    telemetry = await inFlight;
  }

  const reportTelemetry: CachedTelemetry = usedCoordinateMode
    ? {
        ...telemetry,
        city: explicitCity || telemetry.city || loc.city,
        country:
          explicitCountry ||
          (telemetry.country !== "Coordinates" ? telemetry.country : loc.country),
      }
    : {
        ...telemetry,
        city: loc.city,
        country: loc.country,
      };

  const report = buildAirQualityReportFromTelemetry(reportTelemetry, standard);

  if (shouldPersistSnapshot) {
    try {
      const snapshotReport =
        usedCoordinateMode && (explicitCity || explicitCountry)
          ? buildAirQualityReportFromTelemetry(telemetry, standard)
          : report;
      await saveAirQualitySnapshot(snapshotReport);
    } catch (error) {
      logger.warn("air-quality", "Failed to persist air quality snapshot", error);
    }
  }

  return report;
}
