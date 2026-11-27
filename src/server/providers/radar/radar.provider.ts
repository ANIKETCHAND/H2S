import { getServerConfig } from "@/config/server.config";
import { computeUsEpaAqi } from "@/domain";
import { logger } from "@/server/logging/logger";
import {
  findCurrentHourIndex,
  normalizeWindDegrees,
} from "@/server/providers/weather";
import {
  RadarGridResponseSchema,
  type PollutantMetrics,
  type RadarFrame,
  type RadarGridCell,
  type RadarGridCellStep,
  type RadarGridResponse,
} from "@/types/contracts";
import { clamp, clampNonNegative, roundTo } from "@/utils/math";

const GRID_STEP_DEG = 0.35;
const TIMELINE_HOUR_OFFSETS = [0, 3, 6, 9, 12, 15, 18, 21, 24] as const;

const CELL_LAYOUT: ReadonlyArray<{
  row: number;
  col: number;
  label: string;
  dLat: number;
  dLon: number;
}> = [
  { row: 0, col: 0, label: "NW", dLat: GRID_STEP_DEG, dLon: -GRID_STEP_DEG },
  { row: 0, col: 1, label: "N", dLat: GRID_STEP_DEG, dLon: 0 },
  { row: 0, col: 2, label: "NE", dLat: GRID_STEP_DEG, dLon: GRID_STEP_DEG },
  { row: 1, col: 0, label: "W", dLat: 0, dLon: -GRID_STEP_DEG },
  { row: 1, col: 1, label: "Center", dLat: 0, dLon: 0 },
  { row: 1, col: 2, label: "E", dLat: 0, dLon: GRID_STEP_DEG },
  { row: 2, col: 0, label: "SW", dLat: -GRID_STEP_DEG, dLon: -GRID_STEP_DEG },
  { row: 2, col: 1, label: "S", dLat: -GRID_STEP_DEG, dLon: 0 },
  { row: 2, col: 2, label: "SE", dLat: -GRID_STEP_DEG, dLon: GRID_STEP_DEG },
];

interface RainViewerCacheEntry {
  expiresAt: number;
  available: boolean;
  frames: RadarFrame[];
}

interface FrameRegistryEntry {
  path: string;
  time: number;
  expiresAt: number;
}

interface RadarGridCacheEntry {
  expiresAt: number;
  value: RadarGridResponse;
}

interface RainViewerApiResponse {
  version?: string;
  generated?: number;
  host?: string;
  radar?: {
    past?: Array<{
      time?: number;
      path?: string;
    }>;
  };
}

interface OpenMeteoBatchAqItem {
  utc_offset_seconds?: number;
  hourly?: {
    time?: string[];
    pm2_5?: Array<number | null>;
  };
}

interface OpenMeteoBatchWeatherItem {
  utc_offset_seconds?: number;
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    wind_speed_10m?: Array<number | null>;
    wind_direction_10m?: Array<number | null>;
    cloud_cover?: Array<number | null>;
    precipitation?: Array<number | null>;
  };
}

const globalForRadar = globalThis as typeof globalThis & {
  __vayuGuardRainViewerCache?: RainViewerCacheEntry | null;
  __vayuGuardRadarFrameRegistry?: Map<string, FrameRegistryEntry>;
  __vayuGuardRadarGridCache?: Map<string, RadarGridCacheEntry>;
};

function getFrameRegistry(): Map<string, FrameRegistryEntry> {
  if (!globalForRadar.__vayuGuardRadarFrameRegistry) {
    globalForRadar.__vayuGuardRadarFrameRegistry = new Map();
  }
  return globalForRadar.__vayuGuardRadarFrameRegistry;
}

function getRadarGridCache(): Map<string, RadarGridCacheEntry> {
  if (!globalForRadar.__vayuGuardRadarGridCache) {
    globalForRadar.__vayuGuardRadarGridCache = new Map();
  }
  return globalForRadar.__vayuGuardRadarGridCache;
}

/**
 * Clears RainViewer metadata, frame registry, and regional 3x3 radar grid caches (for isolated tests).
 */
export function clearRadarCachesForTests(): void {
  globalForRadar.__vayuGuardRainViewerCache = null;
  getFrameRegistry().clear();
  getRadarGridCache().clear();
}

const SAFE_FRAME_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const SAFE_RAINVIEWER_PATH_REGEX = /^\/v2\/radar\/[a-zA-Z0-9_-]{4,64}$/;

/**
 * Resolves an opaque `frameId` strictly against server-cached RainViewer `past` frames,
 * returning the allowlisted base URL (`https://tilecache.rainviewer.com/v2/radar/...`) or `null`.
 */
export function resolveAllowlistedRadarTileUrl(frameId: string): string | null {
  if (!SAFE_FRAME_ID_REGEX.test(frameId)) {
    return null;
  }
  const entry = getFrameRegistry().get(frameId);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) {
      getFrameRegistry().delete(frameId);
    }
    return null;
  }
  if (!SAFE_RAINVIEWER_PATH_REGEX.test(entry.path)) {
    return null;
  }
  const { radar } = getServerConfig();
  return `${radar.rainViewerTileHost}${entry.path}`;
}

function normalizeGridCoord(lat: number, lon: number): { lat: number; lon: number } {
  const clampedLat = roundTo(clamp(lat, -89.5, 89.5), 4);
  let normalizedLon = ((lon + 180) % 360 + 360) % 360 - 180;
  if (normalizedLon === -180 && lon > 0) normalizedLon = 180;
  return { lat: clampedLat, lon: roundTo(normalizedLon, 4) };
}

function formatRainViewerFrameLabel(unixSec: number): string {
  const dt = new Date(unixSec * 1000);
  const hh = String(dt.getUTCHours()).padStart(2, "0");
  const mm = String(dt.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm} UTC`;
}

function formatTimelineOffsetLabel(offsetHours: number): string {
  return offsetHours === 0 ? "Now" : `+${offsetHours}h`;
}

async function fetchRainViewerPastFrames(): Promise<{
  available: boolean;
  frames: RadarFrame[];
}> {
  const { maps, radar } = getServerConfig();
  const cached = globalForRadar.__vayuGuardRainViewerCache;
  if (cached && cached.expiresAt > Date.now()) {
    return { available: cached.available, frames: cached.frames };
  }

  try {
    const res = await fetch(radar.rainViewerMapsUrl, {
      signal: AbortSignal.timeout(radar.fetchTimeoutMs),
    });
    if (!res.ok) {
      logger.warn("rainviewer", `RainViewer maps JSON HTTP ${res.status}`);
      return { available: false, frames: [] };
    }

    const payload = (await res.json()) as RainViewerApiResponse;
    // Allowlist upstream tile host strictly to prevent SSRF via untrusted JSON host field
    if (payload.host && payload.host !== radar.rainViewerTileHost) {
      logger.warn("rainviewer", "Unexpected RainViewer tile host rejected");
      return { available: false, frames: [] };
    }

    const pastRaw = payload.radar?.past ?? [];
    const registry = getFrameRegistry();
    const now = Date.now();
    const frameTtlMs = Math.max(radar.rainViewerCacheTtlMs * 3, 30 * 60 * 1000);

    // Prune expired registry entries opportunistically
    for (const [key, entry] of registry.entries()) {
      if (entry.expiresAt <= now) {
        registry.delete(key);
      }
    }

    const frames: RadarFrame[] = [];
    for (const item of pastRaw.slice(-12)) {
      const time = item?.time;
      const path = item?.path;
      if (
        typeof time !== "number" ||
        !Number.isInteger(time) ||
        time <= 0 ||
        typeof path !== "string" ||
        !SAFE_RAINVIEWER_PATH_REGEX.test(path)
      ) {
        continue;
      }

      const pathToken = path.split("/").pop()?.slice(0, 16) ?? "frame";
      const frameId = `rv-${time}-${pathToken}`;
      if (!SAFE_FRAME_ID_REGEX.test(frameId)) {
        continue;
      }

      registry.set(frameId, {
        path,
        time,
        expiresAt: now + frameTtlMs,
      });

      frames.push({
        frameId,
        timestampUnix: time,
        timestampIso: new Date(time * 1000).toISOString(),
        label: formatRainViewerFrameLabel(time),
        kind: "past",
        tileProxyTemplate: `${maps.radarTileProxyPath}/${frameId}/{z}/{x}/{y}`,
        maxZoom: 7,
      });
    }

    const available = frames.length > 0;
    globalForRadar.__vayuGuardRainViewerCache = {
      expiresAt: now + radar.rainViewerCacheTtlMs,
      available,
      frames,
    };

    return { available, frames };
  } catch (error) {
    logger.warn("rainviewer", "Failed to load RainViewer weather maps metadata", error);
    return { available: false, frames: [] };
  }
}

function buildFallbackCellStep(
  lat: number,
  lon: number,
  cellIndex: number,
  offsetHours: number,
  nowMs: number
): RadarGridCellStep {
  const ts = new Date(nowMs + offsetHours * 3600_000);
  const hourOfDay = ts.getUTCHours();
  const isNorthernBasin = lat >= 24 && lat <= 35 && lon >= 68 && lon <= 90;
  const basePm25 = isNorthernBasin ? 135 : 32;
  const diurnalFactor =
    hourOfDay >= 12 && hourOfDay <= 16 ? 0.62 : hourOfDay >= 19 || hourOfDay <= 6 ? 1.24 : 0.96;
  const spatialFactor = 0.88 + ((cellIndex % 5) * 0.06);
  const pm25 = roundTo(basePm25 * diurnalFactor * spatialFactor, 1);
  const pollutants: PollutantMetrics = {
    pm25,
    pm10: roundTo(pm25 * 1.6, 1),
    no2: 35,
    o3: 30,
    so2: 10,
    co: 800,
  };

  return {
    timestampIso: ts.toISOString(),
    hourLabel: formatTimelineOffsetLabel(offsetHours),
    pm25,
    usEpaAqi: computeUsEpaAqi(pollutants).aqi,
    windSpeedKmh: roundTo(diurnalFactor < 0.8 ? 13.0 : 5.2 + (cellIndex % 3) * 1.1, 1),
    windDirectionDeg: (300 + cellIndex * 8) % 360,
    temperatureC: roundTo((isNorthernBasin ? 13 : 16) + (diurnalFactor < 0.8 ? 5 : -3), 1),
    cloudCoverPct: 28,
    precipitationMm: 0,
  };
}

function asBatchArray<T>(raw: T | T[] | null | undefined, expectedCount: number): Array<T | undefined> {
  if (!raw) return Array.from({ length: expectedCount }, () => undefined);
  if (Array.isArray(raw)) {
    return Array.from({ length: expectedCount }, (_, idx) => raw[idx] ?? raw[0]);
  }
  return Array.from({ length: expectedCount }, () => raw);
}

/**
 * Fetches RainViewer past precipitation radar frames and a 3x3 regional Open-Meteo
 * PM2.5 + wind + temperature + cloud cover timeline (`Now .. +24h`), cached for 15 minutes.
 */
export async function getRadarGridData(
  lat: number,
  lon: number
): Promise<RadarGridResponse> {
  const { radar, urls } = getServerConfig();
  const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cache = getRadarGridCache();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const coords = CELL_LAYOUT.map((spec) =>
    normalizeGridCoord(lat + spec.dLat, lon + spec.dLon)
  );
  const latsParam = coords.map((c) => c.lat).join(",");
  const lonsParam = coords.map((c) => c.lon).join(",");

  const aqBatchUrl = `${urls.openMeteoAirQuality}?latitude=${latsParam}&longitude=${lonsParam}&hourly=pm2_5&timezone=auto&forecast_days=2`;
  const wxBatchUrl = `${urls.openMeteoWeather}?latitude=${latsParam}&longitude=${lonsParam}&hourly=temperature_2m,wind_speed_10m,wind_direction_10m,cloud_cover,precipitation&timezone=auto&forecast_days=2`;

  const [rvResult, aqResult, wxResult] = await Promise.allSettled([
    fetchRainViewerPastFrames(),
    fetch(aqBatchUrl, { signal: AbortSignal.timeout(radar.fetchTimeoutMs) }).then(
      async (res) => {
        if (!res.ok) throw new Error(`Batch AQ HTTP ${res.status}`);
        return (await res.json()) as OpenMeteoBatchAqItem | OpenMeteoBatchAqItem[];
      }
    ),
    fetch(wxBatchUrl, { signal: AbortSignal.timeout(radar.fetchTimeoutMs) }).then(
      async (res) => {
        if (!res.ok) throw new Error(`Batch Weather HTTP ${res.status}`);
        return (await res.json()) as OpenMeteoBatchWeatherItem | OpenMeteoBatchWeatherItem[];
      }
    ),
  ]);

  const rv =
    rvResult.status === "fulfilled"
      ? rvResult.value
      : { available: false, frames: [] as RadarFrame[] };

  const aqOk = aqResult.status === "fulfilled";
  const wxOk = wxResult.status === "fulfilled";
  const aqItems = aqOk ? asBatchArray(aqResult.value, 9) : Array.from({ length: 9 }, () => undefined);
  const wxItems = wxOk ? asBatchArray(wxResult.value, 9) : Array.from({ length: 9 }, () => undefined);

  const nowMs = Date.now();
  const baseTimes =
    wxItems[4]?.hourly?.time ??
    wxItems[0]?.hourly?.time ??
    aqItems[4]?.hourly?.time ??
    aqItems[0]?.hourly?.time ??
    [];
  const baseOffset =
    wxItems[4]?.utc_offset_seconds ??
    wxItems[0]?.utc_offset_seconds ??
    aqItems[4]?.utc_offset_seconds ??
    0;
  const startIdx = baseTimes.length > 0 ? findCurrentHourIndex(baseTimes, baseOffset) : 0;

  const timelineTimestamps: string[] = TIMELINE_HOUR_OFFSETS.map((offsetHours) => {
    if (baseTimes.length > 0) {
      const idx = Math.min(baseTimes.length - 1, startIdx + offsetHours);
      const raw = baseTimes[idx];
      if (raw) return raw;
    }
    return new Date(nowMs + offsetHours * 3600_000).toISOString();
  });
  const timelineLabels = TIMELINE_HOUR_OFFSETS.map(formatTimelineOffsetLabel);

  const gridCells: RadarGridCell[] = CELL_LAYOUT.map((spec, cellIndex) => {
    const coord = coords[cellIndex]!;
    const aqItem = aqItems[cellIndex];
    const wxItem = wxItems[cellIndex];
    const cellTimes = wxItem?.hourly?.time ?? aqItem?.hourly?.time ?? baseTimes;
    const cellStart =
      cellTimes.length > 0
        ? findCurrentHourIndex(
            cellTimes,
            wxItem?.utc_offset_seconds ?? aqItem?.utc_offset_seconds ?? baseOffset
          )
        : 0;

    const timeline: RadarGridCellStep[] = TIMELINE_HOUR_OFFSETS.map(
      (offsetHours, stepIdx) => {
        const fallback = buildFallbackCellStep(
          coord.lat,
          coord.lon,
          cellIndex,
          offsetHours,
          nowMs
        );
        const aqArr = aqItem?.hourly?.pm2_5;
        const wxHourly = wxItem?.hourly;

        const aqIdx = aqArr && aqArr.length > 0 ? Math.min(aqArr.length - 1, cellStart + offsetHours) : -1;
        const wxIdx =
          wxHourly?.temperature_2m && wxHourly.temperature_2m.length > 0
            ? Math.min(wxHourly.temperature_2m.length - 1, cellStart + offsetHours)
            : -1;

        const rawPm25 = aqIdx >= 0 ? aqArr?.[aqIdx] : undefined;
        const pm25 =
          typeof rawPm25 === "number" && Number.isFinite(rawPm25)
            ? roundTo(clampNonNegative(rawPm25), 1)
            : fallback.pm25;

        const pollutants: PollutantMetrics = {
          pm25,
          pm10: roundTo(pm25 * 1.6, 1),
          no2: 30,
          o3: 30,
          so2: 10,
          co: 700,
        };

        const rawTemp = wxIdx >= 0 ? wxHourly?.temperature_2m?.[wxIdx] : undefined;
        const rawWind = wxIdx >= 0 ? wxHourly?.wind_speed_10m?.[wxIdx] : undefined;
        const rawDir = wxIdx >= 0 ? wxHourly?.wind_direction_10m?.[wxIdx] : undefined;
        const rawCloud = wxIdx >= 0 ? wxHourly?.cloud_cover?.[wxIdx] : undefined;
        const rawPrecip = wxIdx >= 0 ? wxHourly?.precipitation?.[wxIdx] : undefined;

        return {
          timestampIso: timelineTimestamps[stepIdx] ?? fallback.timestampIso,
          hourLabel: timelineLabels[stepIdx] ?? fallback.hourLabel,
          pm25,
          usEpaAqi: computeUsEpaAqi(pollutants).aqi,
          windSpeedKmh:
            typeof rawWind === "number" && Number.isFinite(rawWind)
              ? roundTo(clampNonNegative(rawWind), 1)
              : fallback.windSpeedKmh,
          windDirectionDeg:
            typeof rawDir === "number" && Number.isFinite(rawDir)
              ? normalizeWindDegrees(rawDir)
              : fallback.windDirectionDeg,
          temperatureC:
            typeof rawTemp === "number" && Number.isFinite(rawTemp)
              ? roundTo(rawTemp, 1)
              : fallback.temperatureC,
          cloudCoverPct:
            typeof rawCloud === "number" && Number.isFinite(rawCloud)
              ? roundTo(clamp(rawCloud, 0, 100), 0)
              : fallback.cloudCoverPct,
          precipitationMm:
            typeof rawPrecip === "number" && Number.isFinite(rawPrecip)
              ? roundTo(clampNonNegative(rawPrecip), 2)
              : fallback.precipitationMm,
        };
      }
    );

    return {
      cellId: `cell-${spec.row}-${spec.col}`,
      row: spec.row,
      col: spec.col,
      label: spec.label,
      lat: coord.lat,
      lon: coord.lon,
      timeline,
    };
  });

  const source: RadarGridResponse["source"] =
    aqOk && wxOk
      ? "live"
      : aqOk || wxOk
        ? "partial-fallback"
        : "deterministic-fallback";

  const response = RadarGridResponseSchema.parse({
    centerLat: roundTo(lat, 4),
    centerLon: roundTo(lon, 4),
    generatedAtIso: new Date(nowMs).toISOString(),
    source,
    rainViewerAvailable: rv.available,
    rainViewerAttribution: "RainViewer (past precipitation radar, Universal Blue)",
    rainViewerNote: rv.available
      ? "Live RainViewer past 2h precipitation radar frames; public tier provides past frames only (nowcast/IR discontinued Jan 2026)."
      : "RainViewer precipitation radar feed unavailable right now; displaying 3x3 regional PM2.5 and wind plume grid.",
    radarFrames: rv.frames,
    timelineTimestamps,
    timelineLabels,
    gridCells,
  });

  cache.set(cacheKey, {
    expiresAt: nowMs + radar.cacheTtlMs,
    value: response,
  });

  return response;
}
