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
  getTelemetryCache,
  lookupLocationMetadata,
  resolveCityLocation,
  type CachedTelemetry,
  type GeocodedLocation,
} from "@/server/providers/air-quality";
import type { AirQualityReport, AqiStandard } from "@/types/contracts";

export { clearAirQualityCachesForTests };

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
  const explicitCity = params.cityLabel?.trim() || params.city?.trim();
  const explicitCountry = params.countryLabel?.trim();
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
    const inferred = lookupLocationMetadata(params.lat, params.lon, explicitCity);
    loc = {
      city:
        explicitCity ||
        inferred.city ||
        `${params.lat.toFixed(2)}, ${params.lon.toFixed(2)}`,
      country: explicitCountry || inferred.country || "Coordinates",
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
  const cachedEntry = telemetryCache.get(telemetryKey);

  let telemetry: CachedTelemetry;
  let usedCache = false;
  if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
    usedCache = true;
    telemetry = {
      ...cachedEntry.value,
      city: usedCoordinateMode
        ? explicitCity || cachedEntry.value.city || loc.city
        : loc.city,
      country: usedCoordinateMode
        ? explicitCountry ||
          (cachedEntry.value.country !== "Coordinates"
            ? cachedEntry.value.country
            : loc.country)
        : loc.country,
    };
  } else {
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

    telemetry = fetched;
    telemetryCache.set(telemetryKey, {
      value: telemetry,
      expiresAt: Date.now() + airQuality.cacheTtlMs,
    });
  }

  const report = buildAirQualityReportFromTelemetry(telemetry, standard);

  if (!usedCache) {
    try {
      await saveAirQualitySnapshot(report);
    } catch (error) {
      logger.warn("air-quality", "Failed to persist air quality snapshot", error);
    }
  }

  return report;
}
