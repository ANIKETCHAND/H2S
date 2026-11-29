import { getServerConfig } from "@/config/server.config";
import {
  computeIndiaCpcbAqi,
  computeUsEpaAqi,
  isInEuropeanCamsDomain,
} from "@/domain";
import {
  findCurrentHourIndex,
  getWeatherTelemetry,
  type HourlyWeatherSlice,
} from "@/server/providers/weather";
import type { PollenSummary, PollutantMetrics } from "@/types/contracts";
import { extractHourOfDay, formatHourLabel } from "@/utils/date";
import { clampNonNegative, roundTo } from "@/utils/math";
import type {
  CachedTelemetry,
  DailyAqPeakSlice,
  GeocodedLocation,
  HourlyTelemetrySlice,
} from "./types";

interface OpenMeteoAqResponse {
  utc_offset_seconds?: number;
  hourly?: {
    time?: string[];
    pm2_5?: Array<number | null>;
    pm10?: Array<number | null>;
    nitrogen_dioxide?: Array<number | null>;
    ozone?: Array<number | null>;
    sulphur_dioxide?: Array<number | null>;
    carbon_monoxide?: Array<number | null>;
    dust?: Array<number | null>;
    aerosol_optical_depth?: Array<number | null>;
    alder_pollen?: Array<number | null>;
    birch_pollen?: Array<number | null>;
    grass_pollen?: Array<number | null>;
    mugwort_pollen?: Array<number | null>;
    olive_pollen?: Array<number | null>;
    ragweed_pollen?: Array<number | null>;
  };
}

function finiteOrUndefined(val: unknown): number | undefined {
  return typeof val === "number" && Number.isFinite(val) && val >= 0
    ? val
    : undefined;
}

function extractPollenSummary(
  hourly: NonNullable<OpenMeteoAqResponse["hourly"]>,
  startIndex: number,
  endIndex: number,
  lat: number,
  lon: number
): PollenSummary {
  const keys = [
    { key: "alder", label: "Alder", arr: hourly.alder_pollen },
    { key: "birch", label: "Birch", arr: hourly.birch_pollen },
    { key: "grass", label: "Grass", arr: hourly.grass_pollen },
    { key: "mugwort", label: "Mugwort", arr: hourly.mugwort_pollen },
    { key: "olive", label: "Olive", arr: hourly.olive_pollen },
    { key: "ragweed", label: "Ragweed", arr: hourly.ragweed_pollen },
  ] as const;

  const peaks: Partial<Record<(typeof keys)[number]["key"], number>> = {};
  let anyAvailable = false;
  let dominantType: string | undefined;
  let highestPeak = -1;

  for (const item of keys) {
    if (!item.arr) continue;
    let maxInWindow: number | undefined;
    for (let i = startIndex; i < endIndex; i += 1) {
      const val = finiteOrUndefined(item.arr[i]);
      if (val !== undefined) {
        anyAvailable = true;
        if (maxInWindow === undefined || val > maxInWindow) {
          maxInWindow = val;
        }
      }
    }
    if (maxInWindow !== undefined) {
      const rounded = roundTo(maxInWindow, 1);
      peaks[item.key] = rounded;
      if (rounded > highestPeak) {
        highestPeak = rounded;
        dominantType = item.label;
      }
    }
  }

  if (anyAvailable) {
    return {
      available: true,
      ...peaks,
      dominantType,
      note: "Copernicus CAMS European pollen forecast (grains/m3).",
    };
  }

  const inEurope = isInEuropeanCamsDomain(lat, lon);
  return {
    available: false,
    note: inEurope
      ? "CAMS European pollen feed returned no active grain measurements for this reading."
      : "Open-Meteo CAMS pollen forecasts cover Europe only; monitor Dust & Dander and PM10 outside Europe.",
  };
}

function aggregateDailyAqPeaks(
  hourly: NonNullable<OpenMeteoAqResponse["hourly"]>,
  times: string[]
): DailyAqPeakSlice[] {
  const byDate = new Map<
    string,
    { pm25Peak: number; usEpaAqiPeak: number; indiaCpcbAqiPeak: number }
  >();

  for (let i = 0; i < times.length; i += 1) {
    const rawTime = times[i];
    if (!rawTime) continue;
    const dateIso = rawTime.slice(0, 10);
    const pollutants: PollutantMetrics = {
      pm25: roundTo(clampNonNegative(hourly.pm2_5?.[i]), 1),
      pm10: roundTo(clampNonNegative(hourly.pm10?.[i]), 1),
      no2: roundTo(clampNonNegative(hourly.nitrogen_dioxide?.[i]), 1),
      o3: roundTo(clampNonNegative(hourly.ozone?.[i]), 1),
      so2: roundTo(clampNonNegative(hourly.sulphur_dioxide?.[i]), 1),
      co: roundTo(clampNonNegative(hourly.carbon_monoxide?.[i]), 1),
    };
    const epa = computeUsEpaAqi(pollutants).aqi;
    const cpcb = computeIndiaCpcbAqi(pollutants).aqi;

    const prev = byDate.get(dateIso);
    if (!prev) {
      byDate.set(dateIso, {
        pm25Peak: pollutants.pm25,
        usEpaAqiPeak: epa,
        indiaCpcbAqiPeak: cpcb,
      });
    } else {
      prev.pm25Peak = Math.max(prev.pm25Peak, pollutants.pm25);
      prev.usEpaAqiPeak = Math.max(prev.usEpaAqiPeak, epa);
      prev.indiaCpcbAqiPeak = Math.max(prev.indiaCpcbAqiPeak, cpcb);
    }
  }

  return Array.from(byDate.entries())
    .slice(0, 5)
    .map(([dateIso, vals]) => ({
      dateIso,
      pm25Peak: roundTo(vals.pm25Peak, 1),
      usEpaAqiPeak: vals.usEpaAqiPeak,
      indiaCpcbAqiPeak: vals.indiaCpcbAqiPeak,
    }));
}

/**
 * Fetches 5-day hourly air quality, dust/AOD, and European CAMS pollen concentrations
 * in a SINGLE Open-Meteo AQ HTTP request paired with unified weather telemetry,
 * keeping `slices` compact at 24 points while aggregating Days 1-5 daily AQ peaks.
 */
export async function fetchOpenMeteoTelemetry(
  loc: GeocodedLocation
): Promise<CachedTelemetry> {
  const { airQuality, urls } = getServerConfig();
  const hourlyVariables = [
    "pm2_5",
    "pm10",
    "nitrogen_dioxide",
    "ozone",
    "sulphur_dioxide",
    "carbon_monoxide",
    "dust",
    "aerosol_optical_depth",
    "alder_pollen",
    "birch_pollen",
    "grass_pollen",
    "mugwort_pollen",
    "olive_pollen",
    "ragweed_pollen",
  ].join(",");

  const aqUrl = `${urls.openMeteoAirQuality}?latitude=${loc.lat}&longitude=${loc.lon}&hourly=${hourlyVariables}&timezone=auto&forecast_days=${airQuality.forecastDays}`;

  const [aqRes, weatherBundle] = await Promise.all([
    fetch(aqUrl, { signal: AbortSignal.timeout(airQuality.fetchTimeoutMs) }),
    getWeatherTelemetry(loc.lat, loc.lon),
  ]);

  if (!aqRes.ok) {
    throw new Error(`Open-Meteo Air Quality HTTP ${aqRes.status}`);
  }

  const aqJson = (await aqRes.json()) as OpenMeteoAqResponse;
  const hourlyRaw = aqJson.hourly;
  const times = hourlyRaw?.time ?? [];
  if (!hourlyRaw || times.length === 0) {
    throw new Error("Open-Meteo returned empty hourly time series.");
  }

  const weatherByTime = new Map<string, HourlyWeatherSlice>();
  for (const slice of weatherBundle.hourly) {
    weatherByTime.set(slice.timestampIso, slice);
    weatherByTime.set(slice.timestampIso.slice(0, 13), slice);
  }

  const startIndex = findCurrentHourIndex(times, aqJson.utc_offset_seconds ?? 0);
  const endIndex = Math.min(times.length, startIndex + airQuality.forecastHours);
  const slices: HourlyTelemetrySlice[] = [];

  for (let i = startIndex; i < endIndex; i += 1) {
    const rawTime = times[i] ?? new Date(Date.now() + i * 3600_000).toISOString();
    const hourOfDay = extractHourOfDay(rawTime, i % 24);
    const rawDust = finiteOrUndefined(hourlyRaw.dust?.[i]);
    const rawAod = finiteOrUndefined(hourlyRaw.aerosol_optical_depth?.[i]);

    const pollutants: PollutantMetrics = {
      pm25: roundTo(clampNonNegative(hourlyRaw.pm2_5?.[i]), 1),
      pm10: roundTo(clampNonNegative(hourlyRaw.pm10?.[i]), 1),
      no2: roundTo(clampNonNegative(hourlyRaw.nitrogen_dioxide?.[i]), 1),
      o3: roundTo(clampNonNegative(hourlyRaw.ozone?.[i]), 1),
      so2: roundTo(clampNonNegative(hourlyRaw.sulphur_dioxide?.[i]), 1),
      co: roundTo(clampNonNegative(hourlyRaw.carbon_monoxide?.[i]), 1),
      ...(rawDust !== undefined ? { dust: roundTo(rawDust, 1) } : {}),
      ...(rawAod !== undefined ? { aerosolOpticalDepth: roundTo(rawAod, 2) } : {}),
    };

    const weatherSlice =
      weatherByTime.get(rawTime) ??
      weatherByTime.get(rawTime.slice(0, 13)) ??
      weatherBundle.hourly[i - startIndex];

    slices.push({
      timestampIso: rawTime,
      hourLabel: formatHourLabel(rawTime, hourOfDay),
      hourOfDay,
      pollutants,
      temperatureC: weatherSlice?.temperatureC,
      feelsLikeC: weatherSlice?.feelsLikeC,
      windSpeedKmh: weatherSlice?.windSpeedKmh,
      windGustsKmh: weatherSlice?.windGustsKmh,
      boundaryLayerHeightM: weatherSlice?.boundaryLayerHeightM,
      humidityPct: weatherSlice?.humidityPct,
      dewPointC: weatherSlice?.dewPointC,
      windDirectionDeg: weatherSlice?.windDirectionDeg,
      conditionText: weatherSlice?.conditionText,
      precipitationProbPct: weatherSlice?.precipitationProbPct,
      precipitationMm: weatherSlice?.precipitationMm,
      cloudCoverPct: weatherSlice?.cloudCoverPct,
      uvIndex: weatherSlice?.uvIndex,
      visibilityKm: weatherSlice?.visibilityKm,
      thunderstormProbPct: weatherSlice?.thunderstormProbPct,
      isDay: weatherSlice?.isDay,
    });
  }

  const dailyAqPeaks = aggregateDailyAqPeaks(hourlyRaw, times);
  const pollen = extractPollenSummary(hourlyRaw, startIndex, endIndex, loc.lat, loc.lon);

  return {
    city: loc.city,
    country: loc.country,
    lat: loc.lat,
    lon: loc.lon,
    observedAtIso: new Date().toISOString(),
    source: "open-meteo",
    weather: weatherBundle.current,
    slices,
    dailyWeather: weatherBundle.daily,
    dailyAqPeaks,
    minuteCast: weatherBundle.minuteCast,
    astronomy: weatherBundle.astronomy,
    pollen,
    pressureDelta3hHpa: weatherBundle.pressureDelta3hHpa,
  };
}
