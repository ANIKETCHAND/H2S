import { saveAirQualitySnapshot } from "@/db/repositories";
import {
  GAS_CONVERSION_25C,
  assessInversionRisk,
  buildHealthAdvisory,
  computeIndiaCpcbAqi,
  computeUsEpaAqi,
  selectBestVentilationWindow,
} from "@/domain";
import { getServerEnv } from "@/lib/env";
import {
  CityNotFoundError,
  ValidationError,
  redactSecrets,
  sanitizeCityQuery,
} from "@/lib/security/sanitize";
import {
  AirQualityReportSchema,
  type AirQualityDataSource,
  type AirQualityReport,
  type AqiStandard,
  type HourlyForecastPoint,
  type PollutantMetrics,
} from "@/types/contracts";

const CACHE_TTL_MS = 15 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

interface GeocodedLocation {
  city: string;
  country: string;
  lat: number;
  lon: number;
}

interface HourlyTelemetrySlice {
  timestampIso: string;
  hourLabel: string;
  hourOfDay: number;
  pollutants: PollutantMetrics;
  temperatureC?: number;
  windSpeedKmh?: number;
  boundaryLayerHeightM?: number;
}

interface CachedTelemetry {
  city: string;
  country: string;
  lat: number;
  lon: number;
  observedAtIso: string;
  source: AirQualityDataSource;
  slices: HourlyTelemetrySlice[];
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const globalForAqCache = globalThis as typeof globalThis & {
  __vayuGuardGeocodeCache?: Map<string, CacheEntry<GeocodedLocation>>;
  __vayuGuardTelemetryCache?: Map<string, CacheEntry<CachedTelemetry>>;
};

function getGeocodeCache(): Map<string, CacheEntry<GeocodedLocation>> {
  if (!globalForAqCache.__vayuGuardGeocodeCache) {
    globalForAqCache.__vayuGuardGeocodeCache = new Map();
  }
  return globalForAqCache.__vayuGuardGeocodeCache;
}

function getTelemetryCache(): Map<string, CacheEntry<CachedTelemetry>> {
  if (!globalForAqCache.__vayuGuardTelemetryCache) {
    globalForAqCache.__vayuGuardTelemetryCache = new Map();
  }
  return globalForAqCache.__vayuGuardTelemetryCache;
}

export function clearAirQualityCachesForTests(): void {
  getGeocodeCache().clear();
  getTelemetryCache().clear();
}

const KNOWN_OFFLINE_CITIES: Readonly<Record<string, GeocodedLocation>> = {
  "new delhi": { city: "New Delhi", country: "India", lat: 28.6139, lon: 77.209 },
  delhi: { city: "New Delhi", country: "India", lat: 28.6139, lon: 77.209 },
  bengaluru: { city: "Bengaluru", country: "India", lat: 12.9716, lon: 77.5946 },
  bangalore: { city: "Bengaluru", country: "India", lat: 12.9716, lon: 77.5946 },
  mumbai: { city: "Mumbai", country: "India", lat: 19.076, lon: 72.8777 },
  kolkata: { city: "Kolkata", country: "India", lat: 22.5726, lon: 88.3639 },
  chennai: { city: "Chennai", country: "India", lat: 13.0827, lon: 80.2707 },
  london: { city: "London", country: "United Kingdom", lat: 51.5074, lon: -0.1278 },
  "salt lake city": {
    city: "Salt Lake City",
    country: "United States",
    lat: 40.7608,
    lon: -111.891,
  },
  "los angeles": {
    city: "Los Angeles",
    country: "United States",
    lat: 34.0522,
    lon: -118.2437,
  },
  "new york": { city: "New York", country: "United States", lat: 40.7128, lon: -74.006 },
  beijing: { city: "Beijing", country: "China", lat: 39.9042, lon: 116.4074 },
  lahore: { city: "Lahore", country: "Pakistan", lat: 31.5204, lon: 74.3587 },
  paris: { city: "Paris", country: "France", lat: 48.8566, lon: 2.3522 },
  tokyo: { city: "Tokyo", country: "Japan", lat: 35.6762, lon: 139.6503 },
};

function sanitizeNonNegative(value: unknown, fallback = 0): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function roundTo(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function formatHourLabel(isoOrTimestamp: string, fallbackHour: number): string {
  const match = /T(\d{2}:\d{2})/.exec(isoOrTimestamp);
  if (match?.[1]) {
    return match[1];
  }
  return `${String(fallbackHour).padStart(2, "0")}:00`;
}

function extractHourOfDay(isoOrTimestamp: string, fallbackHour: number): number {
  const match = /T(\d{2}):/.exec(isoOrTimestamp);
  if (match?.[1]) {
    const parsed = Number(match[1]);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 23) {
      return parsed;
    }
  }
  return fallbackHour;
}

async function geocodeWithGoogle(
  city: string,
  apiKey: string
): Promise<GeocodedLocation | null> {
  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
    city
  )}&key=${encodeURIComponent(apiKey)}`;

  const response = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!response.ok) {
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

async function geocodeWithOpenMeteo(city: string): Promise<GeocodedLocation> {
  const queryParts = city
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  const searchName = queryParts[0] ?? city;
  const countryHint = queryParts[1]?.toLowerCase();

  const fetchResults = async (query: string) => {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      query
    )}&count=5&language=en&format=json`;
    const response = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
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
      ? results.find((r) =>
          (r.country ?? "").toLowerCase().includes(countryHint)
        )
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

async function resolveCityLocation(rawCity: string): Promise<GeocodedLocation> {
  const cleanCity = sanitizeCityQuery(rawCity);
  const cacheKey = cleanCity.toLowerCase();
  const cache = getGeocodeCache();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const env = getServerEnv();
  let resolved: GeocodedLocation | null = null;

  if (env.GOOGLE_MAPS_API_KEY) {
    try {
      resolved = await geocodeWithGoogle(cleanCity, env.GOOGLE_MAPS_API_KEY);
    } catch (error) {
      if (error instanceof CityNotFoundError) {
        throw error;
      }
      console.warn(
        "[VayuGuard][geocode-google] Falling back to Open-Meteo:",
        redactSecrets(error instanceof Error ? error.message : "unknown")
      );
    }
  }

  if (!resolved) {
    try {
      resolved = await geocodeWithOpenMeteo(cleanCity);
    } catch (error) {
      if (error instanceof CityNotFoundError) {
        throw error;
      }
      const offlineKnown = KNOWN_OFFLINE_CITIES[cacheKey];
      if (!offlineKnown) {
        throw new CityNotFoundError(
          `City "${cleanCity}" could not be geocoded right now.`
        );
      }
      resolved = offlineKnown;
    }
  }

  cache.set(cacheKey, {
    value: resolved,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return resolved;
}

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
  const safeVal = sanitizeNonNegative(value);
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

async function fetchOpenMeteoWeather(
  lat: number,
  lon: number
): Promise<{
  time?: string[];
  temperature_2m?: Array<number | null>;
  wind_speed_10m?: Array<number | null>;
  boundary_layer_height?: Array<number | null>;
} | null> {
  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,wind_speed_10m,boundary_layer_height&timezone=auto&forecast_days=2`;
  try {
    const res = await fetch(weatherUrl, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      hourly?: {
        time?: string[];
        temperature_2m?: Array<number | null>;
        wind_speed_10m?: Array<number | null>;
        boundary_layer_height?: Array<number | null>;
      };
    };
    return data.hourly ?? null;
  } catch {
    return null;
  }
}

async function fetchGoogleAirQualityTelemetry(
  loc: GeocodedLocation,
  apiKey: string
): Promise<CachedTelemetry | null> {
  try {
    const now = new Date();
    const end = new Date(now.getTime() + 24 * 3600 * 1000);

    const [currentRes, forecastRes, weatherHourly] = await Promise.all([
      fetch(
        `https://airquality.googleapis.com/v1/currentConditions:lookup?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            location: { latitude: loc.lat, longitude: loc.lon },
            universalAqi: true,
            extraComputations: [
              "POLLUTANT_CONCENTRATION",
              "DOMINANT_POLLUTANT_CONCENTRATION",
            ],
          }),
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        }
      ),
      fetch(
        `https://airquality.googleapis.com/v1/forecast:lookup?key=${encodeURIComponent(
          apiKey
        )}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            location: { latitude: loc.lat, longitude: loc.lon },
            period: {
              startTime: now.toISOString(),
              endTime: end.toISOString(),
            },
            pageSize: 24,
            extraComputations: ["POLLUTANT_CONCENTRATION"],
          }),
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        }
      ),
      fetchOpenMeteoWeather(loc.lat, loc.lon),
    ]);

    if (!currentRes.ok) {
      return null;
    }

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
    const slices: HourlyTelemetrySlice[] = [];

    if (rawForecasts.length > 0) {
      for (let idx = 0; idx < Math.min(24, rawForecasts.length); idx += 1) {
        const item = rawForecasts[idx];
        const ts = item?.dateTime ?? new Date(now.getTime() + idx * 3600_000).toISOString();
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
          temperatureC:
            weatherHourly?.temperature_2m?.[idx] ?? undefined,
          windSpeedKmh:
            weatherHourly?.wind_speed_10m?.[idx] !== null &&
            weatherHourly?.wind_speed_10m?.[idx] !== undefined
              ? sanitizeNonNegative(weatherHourly.wind_speed_10m[idx])
              : undefined,
          boundaryLayerHeightM:
            weatherHourly?.boundary_layer_height?.[idx] !== null &&
            weatherHourly?.boundary_layer_height?.[idx] !== undefined
              ? sanitizeNonNegative(weatherHourly.boundary_layer_height[idx])
              : undefined,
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
        temperatureC: weatherHourly?.temperature_2m?.[0] ?? undefined,
        windSpeedKmh:
          weatherHourly?.wind_speed_10m?.[0] !== null &&
          weatherHourly?.wind_speed_10m?.[0] !== undefined
            ? sanitizeNonNegative(weatherHourly.wind_speed_10m[0])
            : undefined,
        boundaryLayerHeightM:
          weatherHourly?.boundary_layer_height?.[0] !== null &&
          weatherHourly?.boundary_layer_height?.[0] !== undefined
            ? sanitizeNonNegative(weatherHourly.boundary_layer_height[0])
            : undefined,
      });
    }

    return {
      city: loc.city,
      country: loc.country,
      lat: loc.lat,
      lon: loc.lon,
      observedAtIso: currentJson.dateTime ?? now.toISOString(),
      source: "google-air-quality",
      slices,
    };
  } catch {
    return null;
  }
}

function findCurrentHourIndex(times: string[], utcOffsetSeconds: number): number {
  if (times.length === 0) return 0;
  const localNowMs = Date.now() + utcOffsetSeconds * 1000;
  const localHourPrefix = new Date(localNowMs).toISOString().slice(0, 13);
  const exactIdx = times.findIndex((t) => t.startsWith(localHourPrefix));
  return exactIdx >= 0 ? exactIdx : 0;
}

async function fetchOpenMeteoTelemetry(
  loc: GeocodedLocation
): Promise<CachedTelemetry> {
  const aqUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${loc.lat}&longitude=${loc.lon}&hourly=pm2_5,pm10,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide,us_aqi,european_aqi&timezone=auto&forecast_days=2`;
  const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&hourly=temperature_2m,wind_speed_10m,boundary_layer_height&timezone=auto&forecast_days=2`;

  const [aqRes, weatherRes] = await Promise.all([
    fetch(aqUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }),
    fetch(weatherUrl, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }).catch(
      () => null
    ),
  ]);

  if (!aqRes.ok) {
    throw new Error(`Open-Meteo Air Quality HTTP ${aqRes.status}`);
  }

  const aqJson = (await aqRes.json()) as {
    utc_offset_seconds?: number;
    hourly?: {
      time?: string[];
      pm2_5?: Array<number | null>;
      pm10?: Array<number | null>;
      nitrogen_dioxide?: Array<number | null>;
      ozone?: Array<number | null>;
      sulphur_dioxide?: Array<number | null>;
      carbon_monoxide?: Array<number | null>;
    };
  };

  const weatherJson =
    weatherRes && weatherRes.ok
      ? ((await weatherRes.json()) as {
          hourly?: {
            time?: string[];
            temperature_2m?: Array<number | null>;
            wind_speed_10m?: Array<number | null>;
            boundary_layer_height?: Array<number | null>;
          };
        })
      : null;

  const weatherByTime = new Map<
    string,
    { temp?: number; wind?: number; blh?: number }
  >();
  const weatherTimes = weatherJson?.hourly?.time ?? [];
  for (let k = 0; k < weatherTimes.length; k += 1) {
    const wt = weatherTimes[k];
    if (!wt) continue;
    const tVal = weatherJson?.hourly?.temperature_2m?.[k];
    const wVal = weatherJson?.hourly?.wind_speed_10m?.[k];
    const bVal = weatherJson?.hourly?.boundary_layer_height?.[k];
    weatherByTime.set(wt, {
      temp: typeof tVal === "number" && Number.isFinite(tVal) ? tVal : undefined,
      wind:
        typeof wVal === "number" && Number.isFinite(wVal)
          ? Math.max(0, wVal)
          : undefined,
      blh:
        typeof bVal === "number" && Number.isFinite(bVal)
          ? Math.max(0, bVal)
          : undefined,
    });
  }

  const times = aqJson.hourly?.time ?? [];
  if (times.length === 0) {
    throw new Error("Open-Meteo returned empty hourly time series.");
  }

  const startIndex = findCurrentHourIndex(times, aqJson.utc_offset_seconds ?? 0);
  const endIndex = Math.min(times.length, startIndex + 24);
  const slices: HourlyTelemetrySlice[] = [];

  for (let i = startIndex; i < endIndex; i += 1) {
    const rawTime = times[i] ?? new Date(Date.now() + i * 3600_000).toISOString();
    const hourOfDay = extractHourOfDay(rawTime, i % 24);
    const pollutants: PollutantMetrics = {
      pm25: roundTo(sanitizeNonNegative(aqJson.hourly?.pm2_5?.[i]), 1),
      pm10: roundTo(sanitizeNonNegative(aqJson.hourly?.pm10?.[i]), 1),
      no2: roundTo(sanitizeNonNegative(aqJson.hourly?.nitrogen_dioxide?.[i]), 1),
      o3: roundTo(sanitizeNonNegative(aqJson.hourly?.ozone?.[i]), 1),
      so2: roundTo(sanitizeNonNegative(aqJson.hourly?.sulphur_dioxide?.[i]), 1),
      co: roundTo(sanitizeNonNegative(aqJson.hourly?.carbon_monoxide?.[i]), 1),
    };

    const weatherSlice = weatherByTime.get(rawTime);

    slices.push({
      timestampIso: rawTime,
      hourLabel: formatHourLabel(rawTime, hourOfDay),
      hourOfDay,
      pollutants,
      temperatureC: weatherSlice?.temp,
      windSpeedKmh: weatherSlice?.wind,
      boundaryLayerHeightM: weatherSlice?.blh,
    });
  }

  return {
    city: loc.city,
    country: loc.country,
    lat: loc.lat,
    lon: loc.lon,
    observedAtIso: new Date().toISOString(),
    source: "open-meteo",
    slices,
  };
}

/**
 * Generates an honest seasonal winter-smog fallback when live upstream APIs fail or time out.
 */
function buildDeterministicFallbackTelemetry(
  loc: GeocodedLocation
): CachedTelemetry {
  const lower = loc.city.toLowerCase();
  const isSevereBasin =
    lower.includes("delhi") ||
    lower.includes("lahore") ||
    lower.includes("beijing") ||
    (loc.lat >= 24 && loc.lat <= 33 && loc.lon >= 70 && loc.lon <= 89);
  const isModerateCity =
    lower.includes("bengaluru") ||
    lower.includes("mumbai") ||
    lower.includes("salt lake");

  const basePm25 = isSevereBasin ? 145 : isModerateCity ? 48 : 26;
  const now = new Date();
  const slices: HourlyTelemetrySlice[] = [];

  for (let offset = 0; offset < 24; offset += 1) {
    const ts = new Date(now.getTime() + offset * 3600_000);
    const hourOfDay = ts.getUTCHours();
    // Diurnal winter inversion curve: stagnant morning/evening peaks, afternoon dispersion dip (12:00-16:00)
    const isAfternoonDip = hourOfDay >= 12 && hourOfDay <= 16;
    const isMorningPeak = hourOfDay >= 6 && hourOfDay <= 10;
    const isEveningTrap = hourOfDay >= 19 || hourOfDay <= 2;

    const factor = isAfternoonDip
      ? 0.58
      : isMorningPeak
        ? 1.25
        : isEveningTrap
          ? 1.3
          : 0.95;
    const pm25 = roundTo(basePm25 * factor, 1);
    const windSpeedKmh = isAfternoonDip ? 13.5 : isMorningPeak || isEveningTrap ? 3.8 : 7.2;
    const boundaryLayerHeightM = isAfternoonDip ? 780 : isMorningPeak || isEveningTrap ? 155 : 340;
    const temperatureC = isAfternoonDip ? 18.5 : 9.0;

    slices.push({
      timestampIso: ts.toISOString(),
      hourLabel: `${String(hourOfDay).padStart(2, "0")}:00`,
      hourOfDay,
      pollutants: {
        pm25,
        pm10: roundTo(pm25 * 1.65, 1),
        no2: roundTo(isSevereBasin ? 64 * factor : 34 * factor, 1),
        o3: roundTo(isAfternoonDip ? 58 : 24, 1),
        so2: roundTo(isSevereBasin ? 19 : 9, 1),
        co: roundTo(isSevereBasin ? 1850 * factor : 720 * factor, 1),
      },
      temperatureC,
      windSpeedKmh,
      boundaryLayerHeightM,
    });
  }

  return {
    city: loc.city,
    country: loc.country,
    lat: loc.lat,
    lon: loc.lon,
    observedAtIso: now.toISOString(),
    source: "deterministic-fallback",
    slices,
  };
}

function buildReportFromTelemetry(
  telemetry: CachedTelemetry,
  standard: AqiStandard
): AirQualityReport {
  const hourlyRaw: HourlyForecastPoint[] = telemetry.slices.map((slice) => {
    const epa = computeUsEpaAqi(slice.pollutants);
    const cpcb = computeIndiaCpcbAqi(slice.pollutants);
    const inv = assessInversionRisk({
      pm25: slice.pollutants.pm25,
      pm10: slice.pollutants.pm10,
      no2: slice.pollutants.no2,
      temperatureC: slice.temperatureC,
      windSpeedKmh: slice.windSpeedKmh,
      boundaryLayerHeightM: slice.boundaryLayerHeightM,
      hourOfDay: slice.hourOfDay,
    });

    return {
      timestampIso: slice.timestampIso,
      hourLabel: slice.hourLabel,
      aqi: standard === "INDIA_CPCB" ? cpcb.aqi : epa.aqi,
      pm25: slice.pollutants.pm25,
      pm10: slice.pollutants.pm10,
      inversionRisk: inv.risk,
      temperatureC: slice.temperatureC,
      windSpeedKmh: slice.windSpeedKmh,
      boundaryLayerHeightM: slice.boundaryLayerHeightM,
      ventilationWindowOpen: false,
    };
  });

  const windowSelection = selectBestVentilationWindow(hourlyRaw);
  const openSet = new Set(windowSelection.openIndices);
  const hourlyForecast = hourlyRaw.map((point, index) => ({
    ...point,
    ventilationWindowOpen: openSet.has(index),
  }));

  const currentSlice = telemetry.slices[0];
  if (!currentSlice) {
    throw new Error("Telemetry contained zero hourly slices.");
  }

  const currentEpa = computeUsEpaAqi(currentSlice.pollutants);
  const currentCpcb = computeIndiaCpcbAqi(currentSlice.pollutants);
  const selectedResult = standard === "INDIA_CPCB" ? currentCpcb : currentEpa;

  const currentInversion = assessInversionRisk({
    pm25: currentSlice.pollutants.pm25,
    pm10: currentSlice.pollutants.pm10,
    no2: currentSlice.pollutants.no2,
    temperatureC: currentSlice.temperatureC,
    windSpeedKmh: currentSlice.windSpeedKmh,
    boundaryLayerHeightM: currentSlice.boundaryLayerHeightM,
    hourOfDay: currentSlice.hourOfDay,
  });

  const healthAdvisory = buildHealthAdvisory({
    standard,
    aqi: selectedResult.aqi,
    category: selectedResult.category,
    dominantPollutant: selectedResult.dominantPollutant,
    inversionRisk: currentInversion.risk,
    pm25: currentSlice.pollutants.pm25,
  });

  return AirQualityReportSchema.parse({
    city: telemetry.city,
    country: telemetry.country,
    lat: telemetry.lat,
    lon: telemetry.lon,
    observedAtIso: telemetry.observedAtIso,
    source: telemetry.source,
    standard,
    aqi: selectedResult.aqi,
    usEpaAqi: currentEpa.aqi,
    indiaCpcbAqi: currentCpcb.aqi,
    category: selectedResult.category,
    dominantPollutant: selectedResult.dominantPollutant,
    pollutants: currentSlice.pollutants,
    inversionRisk: currentInversion.risk,
    inversionReason: currentInversion.reason,
    bestVentilationWindow: windowSelection.windowLabel,
    healthAdvisory,
    hourlyForecast,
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

function lookupLocationMetadata(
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

/**
 * Fetches or serves cached live air quality & inversion telemetry for a city or coordinates.
 */
export async function getAirQualityReport(
  params: GetAirQualityParams
): Promise<AirQualityReport> {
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
      throw new ValidationError("Latitude must be [-90, 90] and longitude [-180, 180].");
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
      if (error instanceof CityNotFoundError) {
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
  if (cachedEntry && cachedEntry.expiresAt > Date.now()) {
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
    const env = getServerEnv();
    let fetched: CachedTelemetry | null = null;

    if (env.GOOGLE_MAPS_API_KEY) {
      fetched = await fetchGoogleAirQualityTelemetry(loc, env.GOOGLE_MAPS_API_KEY);
    }

    if (!fetched) {
      try {
        fetched = await fetchOpenMeteoTelemetry(loc);
      } catch (error) {
        console.warn(
          "[VayuGuard][air-quality] Upstream fetch failed, serving deterministic seasonal fallback:",
          redactSecrets(error instanceof Error ? error.message : "network error")
        );
        fetched = buildDeterministicFallbackTelemetry(loc);
      }
    }

    telemetry = fetched;
    telemetryCache.set(telemetryKey, {
      value: telemetry,
      expiresAt: Date.now() + CACHE_TTL_MS,
    });
  }

  const report = buildReportFromTelemetry(telemetry, standard);

  try {
    await saveAirQualitySnapshot(report);
  } catch (error) {
    console.warn(
      "[VayuGuard][air-quality] Failed to persist snapshot:",
      redactSecrets(error instanceof Error ? error.message : "db error")
    );
  }

  return report;
}
