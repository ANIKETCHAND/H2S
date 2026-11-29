import { getServerConfig } from "@/config/server.config";
import { GAS_CONVERSION_25C, isInEuropeanCamsDomain } from "@/domain";
import { logger } from "@/server/logging/logger";
import {
  findCurrentHourIndex,
  getOpenMeteoWeatherTelemetry,
  getWeatherTelemetry,
  type WeatherTelemetryBundle,
} from "@/server/providers/weather";
import type { PollutantMetrics } from "@/types/contracts";
import { extractHourOfDay, formatHourLabel } from "@/utils/date";
import { clampNonNegative, roundTo } from "@/utils/math";
import type { CachedTelemetry, GeocodedLocation, HourlyTelemetrySlice } from "./types";

interface GooglePollutantEntry {
  code?: string;
  concentration?: {
    value?: number;
    units?: string;
  };
}

function googleConcentrationToUgM3(
  code: string,
  value: number,
  units: string | undefined
): number {
  const safeVal = clampNonNegative(value);
  if (units === "PARTS_PER_MILLION") {
    if (code === "co") return safeVal * GAS_CONVERSION_25C.coUgM3PerPpm;
    return safeVal * 1000;
  }
  if (units === "PARTS_PER_BILLION") {
    if (code === "no2") return safeVal * GAS_CONVERSION_25C.no2UgM3PerPpb;
    if (code === "o3") return safeVal * GAS_CONVERSION_25C.o3UgM3PerPpb;
    if (code === "so2") return safeVal * GAS_CONVERSION_25C.so2UgM3PerPpb;
    if (code === "co") return (safeVal / 1000) * GAS_CONVERSION_25C.coUgM3PerPpm;
  }
  return safeVal;
}

function mapGooglePollutants(entries: GooglePollutantEntry[] | undefined): PollutantMetrics {
  const metrics: PollutantMetrics = {
    pm25: 0,
    pm10: 0,
    no2: 0,
    o3: 0,
    so2: 0,
    co: 0,
  };

  for (const entry of entries ?? []) {
    const code = (entry.code ?? "").toLowerCase();
    const val = entry.concentration?.value;
    if (typeof val !== "number" || !Number.isFinite(val)) continue;
    const ugM3 = roundTo(
      googleConcentrationToUgM3(code, val, entry.concentration?.units),
      1
    );

    if (code === "pm25") metrics.pm25 = ugM3;
    else if (code === "pm10") metrics.pm10 = ugM3;
    else if (code === "no2") metrics.no2 = ugM3;
    else if (code === "o3") metrics.o3 = ugM3;
    else if (code === "so2") metrics.so2 = ugM3;
    else if (code === "co") metrics.co = ugM3;
  }

  return metrics;
}

function extractHourlyWeatherFields(
  weatherBundle: WeatherTelemetryBundle,
  weatherIndex: number,
  blhBundle: WeatherTelemetryBundle | null,
  blhIndex: number
): Pick<
  HourlyTelemetrySlice,
  | "temperatureC"
  | "feelsLikeC"
  | "windSpeedKmh"
  | "windGustsKmh"
  | "boundaryLayerHeightM"
  | "humidityPct"
  | "dewPointC"
  | "windDirectionDeg"
  | "conditionText"
  | "precipitationProbPct"
  | "precipitationMm"
  | "cloudCoverPct"
  | "uvIndex"
  | "visibilityKm"
  | "thunderstormProbPct"
  | "isDay"
> {
  const slice = weatherBundle.hourly[weatherIndex] ?? weatherBundle.hourly[0];
  const blhSlice = blhBundle?.hourly[blhIndex] ?? blhBundle?.hourly[0];

  return {
    temperatureC: slice?.temperatureC,
    feelsLikeC: slice?.feelsLikeC,
    windSpeedKmh: slice?.windSpeedKmh,
    windGustsKmh: slice?.windGustsKmh ?? blhSlice?.windGustsKmh,
    boundaryLayerHeightM:
      slice?.boundaryLayerHeightM ?? blhSlice?.boundaryLayerHeightM,
    humidityPct: slice?.humidityPct,
    dewPointC: slice?.dewPointC,
    windDirectionDeg: slice?.windDirectionDeg,
    conditionText: slice?.conditionText,
    precipitationProbPct: slice?.precipitationProbPct,
    precipitationMm: slice?.precipitationMm ?? blhSlice?.precipitationMm,
    cloudCoverPct: slice?.cloudCoverPct ?? blhSlice?.cloudCoverPct,
    uvIndex: slice?.uvIndex,
    visibilityKm: slice?.visibilityKm ?? blhSlice?.visibilityKm,
    thunderstormProbPct: slice?.thunderstormProbPct ?? blhSlice?.thunderstormProbPct,
    isDay: slice?.isDay ?? blhSlice?.isDay,
  };
}

/**
 * Fetches current and 24-hour forecast pollutant telemetry from Google Air Quality API
 * enriched with Google Weather API (or Open-Meteo meteorology & boundary-layer height).
 */
export async function fetchGoogleAirQualityTelemetry(
  loc: GeocodedLocation,
  apiKey: string
): Promise<CachedTelemetry | null> {
  const { airQuality, urls } = getServerConfig();
  try {
    const now = new Date();
    const end = new Date(now.getTime() + airQuality.forecastHours * 3600 * 1000);
    const googleAqHeaders = {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
    };

    const [currentRes, forecastRes, weatherBundle, openMeteoBlhBundle] =
      await Promise.all([
        fetch(urls.googleAirQualityCurrent, {
          method: "POST",
          headers: googleAqHeaders,
          body: JSON.stringify({
            location: { latitude: loc.lat, longitude: loc.lon },
            universalAqi: true,
            extraComputations: [
              "POLLUTANT_CONCENTRATION",
              "DOMINANT_POLLUTANT_CONCENTRATION",
            ],
          }),
          signal: AbortSignal.timeout(airQuality.fetchTimeoutMs),
        }),
        fetch(urls.googleAirQualityForecast, {
          method: "POST",
          headers: googleAqHeaders,
          body: JSON.stringify({
            location: { latitude: loc.lat, longitude: loc.lon },
            period: {
              startTime: now.toISOString(),
              endTime: end.toISOString(),
            },
            pageSize: airQuality.forecastHours,
            extraComputations: ["POLLUTANT_CONCENTRATION"],
          }),
          signal: AbortSignal.timeout(airQuality.fetchTimeoutMs),
        }),
        getWeatherTelemetry(loc.lat, loc.lon),
        getOpenMeteoWeatherTelemetry(loc.lat, loc.lon),
      ]);

    if (!currentRes.ok) {
      logger.warn(
        "google-air-quality",
        `Current conditions lookup failed with HTTP ${currentRes.status}`
      );
      return null;
    }

    // Google Weather omits mixing height; attach parallel Open-Meteo BLH bundle when Google Weather won.
    const blhBundle =
      weatherBundle.current.weatherSource === "google-weather"
        ? openMeteoBlhBundle
        : null;

    const currentJson = (await currentRes.json()) as {
      dateTime?: string;
      pollutants?: GooglePollutantEntry[];
    };
    const currentPollutants = mapGooglePollutants(currentJson.pollutants);

    const forecastJson = forecastRes.ok
      ? ((await forecastRes.json()) as {
          hourlyForecasts?: Array<{
            dateTime?: string;
            pollutants?: GooglePollutantEntry[];
          }>;
        })
      : { hourlyForecasts: [] };

    const rawForecasts = forecastJson.hourlyForecasts ?? [];
    const weatherStartIdx =
      weatherBundle.current.weatherSource === "open-meteo"
        ? findCurrentHourIndex(
            weatherBundle.hourly.map((h) => h.timestampIso),
            weatherBundle.utcOffsetSeconds ?? 0
          )
        : 0;
    const blhStartIdx = blhBundle
      ? findCurrentHourIndex(
          blhBundle.hourly.map((h) => h.timestampIso),
          blhBundle.utcOffsetSeconds ?? 0
        )
      : 0;

    const slices: HourlyTelemetrySlice[] = [];

    if (rawForecasts.length > 0) {
      for (
        let idx = 0;
        idx < Math.min(airQuality.forecastHours, rawForecasts.length);
        idx += 1
      ) {
        const item = rawForecasts[idx];
        const ts =
          item?.dateTime ?? new Date(now.getTime() + idx * 3600_000).toISOString();
        const pollutants =
          idx === 0 && currentPollutants.pm25 > 0
            ? currentPollutants
            : mapGooglePollutants(item?.pollutants);
        const hourOfDay = extractHourOfDay(ts, (now.getUTCHours() + idx) % 24);

        slices.push({
          timestampIso: ts,
          hourLabel: formatHourLabel(ts, hourOfDay),
          hourOfDay,
          pollutants,
          ...extractHourlyWeatherFields(
            weatherBundle,
            weatherStartIdx + idx,
            blhBundle,
            blhStartIdx + idx
          ),
        });
      }
    } else {
      const ts = currentJson.dateTime ?? now.toISOString();
      const hourOfDay = extractHourOfDay(ts, now.getUTCHours());
      slices.push({
        timestampIso: ts,
        hourLabel: formatHourLabel(ts, hourOfDay),
        hourOfDay,
        pollutants: currentPollutants,
        ...extractHourlyWeatherFields(weatherBundle, weatherStartIdx, blhBundle, blhStartIdx),
      });
    }

    const dailyWeather =
      weatherBundle.daily && weatherBundle.daily.length > 0
        ? weatherBundle.daily
        : blhBundle?.daily;
    const minuteCast = weatherBundle.minuteCast ?? blhBundle?.minuteCast;
    const astronomy = weatherBundle.astronomy ?? blhBundle?.astronomy;

    const inEurope = isInEuropeanCamsDomain(loc.lat, loc.lon);

    return {
      city: loc.city,
      country: loc.country,
      lat: loc.lat,
      lon: loc.lon,
      observedAtIso: currentJson.dateTime ?? now.toISOString(),
      source: "google-air-quality",
      weather: weatherBundle.current,
      slices,
      dailyWeather,
      minuteCast,
      astronomy,
      pressureDelta3hHpa: weatherBundle.pressureDelta3hHpa,
      pollen: {
        available: false,
        note: inEurope
          ? "Google Air Quality endpoint omits CAMS pollen grain counts; monitor Dust & Dander and PM10."
          : "Open-Meteo CAMS pollen forecasts cover Europe only; monitor Dust & Dander and PM10 outside Europe.",
      },
    };
  } catch (error) {
    logger.warn("google-air-quality", "Google Air Quality lookup failed", error);
    return null;
  }
}
