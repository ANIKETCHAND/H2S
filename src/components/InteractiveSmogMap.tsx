"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Cloud,
  CloudRain,
  Compass,
  ExternalLink,
  Layers,
  Map as MapIcon,
  MapPin,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipBack,
  SkipForward,
  Thermometer,
  WifiOff,
  Wind,
} from "lucide-react";
import { APP_CONFIG } from "@/config/app.config";
import type {
  AirQualityReport,
  HouseholdProfile,
  MapsConfigResponse,
  RadarFrame,
  RadarGridCell,
  RadarGridCellStep,
  RadarGridResponse,
} from "@/types/contracts";
import { formatNumber, getAqiVisualMeta } from "@/utils";
import { fetchMapsConfig, fetchRadarGrid } from "@/components/api";

interface InteractiveSmogMapProps {
  report: AirQualityReport | null;
  profiles: HouseholdProfile[];
  isLoading: boolean;
  onSelectCoords: (lat: number, lon: number) => void;
  onSelectCity: (city: string) => void;
}

interface GoogleMapsNamespace {
  maps?: {
    Map: new (el: HTMLElement, opts: Record<string, unknown>) => {
      setCenter: (pos: { lat: number; lng: number }) => void;
      setZoom: (zoom: number) => void;
      getZoom?: () => number;
      addListener: (
        event: string,
        handler: (e: { latLng?: { lat: () => number; lng: () => number } }) => void,
      ) => void;
      overlayMapTypes: {
        clear: () => void;
        push: (layer: unknown) => void;
      };
    };
    Marker: new (opts: Record<string, unknown>) => {
      setMap: (map: unknown | null) => void;
      addListener: (event: string, handler: () => void) => void;
    };
    ImageMapType: new (opts: {
      getTileUrl: (coord: { x: number; y: number }, zoom: number) => string;
      tileSize: unknown;
      maxZoom: number;
      minZoom: number;
      opacity: number;
      name: string;
    }) => unknown;
    Size: new (w: number, h: number) => unknown;
  };
}

let googleMapsScriptPromise: Promise<boolean> | null = null;

function loadGoogleMapsJs(apiKey: string): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  const win = window as unknown as { google?: GoogleMapsNamespace };
  if (win.google?.maps) return Promise.resolve(true);
  if (googleMapsScriptPromise) return googleMapsScriptPromise;

  googleMapsScriptPromise = new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(Boolean(win.google?.maps));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return googleMapsScriptPromise;
}

const WORLD_W = 800;
const WORLD_H = 380;
const PLAYBACK_INTERVAL_MS = 950;

function projectLon(lon: number): number {
  return ((Math.max(-180, Math.min(180, lon)) + 180) / 360) * WORLD_W;
}

function projectLat(lat: number): number {
  const clamped = Math.max(-85, Math.min(85, lat));
  return ((85 - clamped) / 170) * WORLD_H;
}

const CONTINENT_SILHOUETTES = [
  // North America
  "M 70 68 L 145 55 L 220 74 L 245 110 L 210 142 L 175 162 L 164 195 L 138 188 L 122 156 L 94 126 L 68 95 Z",
  // South America
  "M 185 204 L 238 212 L 270 250 L 252 308 L 224 352 L 204 345 L 198 286 L 178 242 Z",
  // Europe
  "M 372 72 L 430 62 L 478 78 L 472 114 L 428 128 L 385 124 L 368 98 Z",
  // Africa
  "M 368 134 L 444 134 L 486 168 L 492 224 L 456 296 L 422 306 L 398 248 L 362 194 Z",
  // Asia + India subcontinent
  "M 476 62 L 620 56 L 724 84 L 732 130 L 664 156 L 626 196 L 598 228 L 570 220 L 552 178 L 520 162 L 482 148 L 470 112 Z",
  // Australia
  "M 636 254 L 714 252 L 736 292 L 708 326 L 648 318 L 628 286 Z",
] as const;

type TimelineMode = "radar" | "forecast";

function getPm25ScaleColor(pm25: number): string {
  if (pm25 <= 12) return "#047857";
  if (pm25 <= 35.4) return "#B45309";
  if (pm25 <= 55.4) return "#C2410C";
  if (pm25 <= 150.4) return "#B91C1C";
  if (pm25 <= 250.4) return "#6B21A8";
  return "#881337";
}

function getTempScaleColor(tempC: number): string {
  if (tempC < 5) return "#0284C7";
  if (tempC < 15) return "#0EA5E9";
  if (tempC < 24) return "#10B981";
  if (tempC < 32) return "#D97706";
  return "#DC2626";
}

function getCloudCellAppearance(cloudPct: number): {
  fill: string;
  opacity: number;
} {
  const clamped = Math.max(0, Math.min(100, cloudPct));
  if (clamped < 20) return { fill: "#E2E8F0", opacity: 0.14 };
  if (clamped < 50) return { fill: "#CBD5E1", opacity: 0.28 };
  if (clamped < 80) return { fill: "#94A3B8", opacity: 0.44 };
  return { fill: "#F8FAFC", opacity: 0.62 };
}

function getPrecipCellAppearance(mm: number): {
  fill: string;
  opacity: number;
} {
  if (mm <= 0.05) return { fill: "#0EA5E9", opacity: 0.08 };
  if (mm < 1.0) return { fill: "#38BDF8", opacity: 0.45 };
  if (mm < 4.0) return { fill: "#2563EB", opacity: 0.65 };
  return { fill: "#1D4ED8", opacity: 0.82 };
}

function resolveCellStep(
  cell: RadarGridCell,
  stepIdx: number,
): RadarGridCellStep | undefined {
  return cell.timeline[stepIdx] ?? cell.timeline[0];
}

interface RegionalSummary {
  pm25Min: number;
  pm25Max: number;
  tempMin: number;
  tempMax: number;
  cloudMin: number;
  cloudMax: number;
  windMax: number;
  precipMax: number;
}

function computeRegionalSummary(
  gridCells: RadarGridCell[],
  stepIdx: number,
): RegionalSummary | null {
  if (gridCells.length === 0) return null;

  let pm25Min = Infinity;
  let pm25Max = -Infinity;
  let tempMin = Infinity;
  let tempMax = -Infinity;
  let cloudMin = Infinity;
  let cloudMax = -Infinity;
  let windMax = 0;
  let precipMax = 0;

  for (const cell of gridCells) {
    const step = resolveCellStep(cell, stepIdx);
    if (!step) continue;
    pm25Min = Math.min(pm25Min, step.pm25);
    pm25Max = Math.max(pm25Max, step.pm25);
    tempMin = Math.min(tempMin, step.temperatureC);
    tempMax = Math.max(tempMax, step.temperatureC);
    cloudMin = Math.min(cloudMin, step.cloudCoverPct);
    cloudMax = Math.max(cloudMax, step.cloudCoverPct);
    windMax = Math.max(windMax, step.windSpeedKmh);
    precipMax = Math.max(precipMax, step.precipitationMm);
  }

  if (!Number.isFinite(pm25Min)) return null;
  return {
    pm25Min,
    pm25Max,
    tempMin,
    tempMax,
    cloudMin,
    cloudMax,
    windMax,
    precipMax,
  };
}

interface RegionalSvgOverlaysProps {
  gridCells: RadarGridCell[];
  stepIdx: number;
  zoom: number;
  activeX: number;
  activeY: number;
  plumeColor: string;
  plumeRadius: number;
  windDeg: number;
  showPlume: boolean;
  showWind: boolean;
  showPrecipRadar: boolean;
  showClouds: boolean;
  showTemperature: boolean;
  rainViewerAvailable: boolean;
  radarFrameIdx: number;
}

/**
 * Renders 3x3 regional overlays and dispersion vectors directly in the SVG Geo Explorer.
 * Marked `pointer-events-none` so coordinate sampling clicks always reach `<svg>`.
 */
function RegionalSvgOverlays({
  gridCells,
  stepIdx,
  zoom,
  activeX,
  activeY,
  plumeColor,
  plumeRadius,
  windDeg,
  showPlume,
  showWind,
  showPrecipRadar,
  showClouds,
  showTemperature,
  rainViewerAvailable,
  radarFrameIdx,
}: RegionalSvgOverlaysProps) {
  const invSqrtZoom = 1 / Math.sqrt(zoom);
  const cellSize = 24 * invSqrtZoom;
  const cellGap = 1.2 * invSqrtZoom;
  const hasGrid = gridCells.length === 9;

  return (
    <g className="pointer-events-none">
      {/* 3x3 Regional Layer Cells */}
      {hasGrid &&
        gridCells.map((cell) => {
          const step = resolveCellStep(cell, stepIdx);
          if (!step) return null;

          const cx = activeX + (cell.col - 1) * cellSize;
          const cy = activeY + (cell.row - 1) * cellSize;
          const rx = cx - cellSize / 2 + cellGap / 2;
          const ry = cy - cellSize / 2 + cellGap / 2;
          const size = Math.max(2, cellSize - cellGap);

          const pmColor = getPm25ScaleColor(step.pm25);
          const cloudStyle = getCloudCellAppearance(step.cloudCoverPct);
          const tempColor = getTempScaleColor(step.temperatureC);
          const precipStyle = getPrecipCellAppearance(step.precipitationMm);
          const radarEchoPulse =
            showPrecipRadar && rainViewerAvailable && step.precipitationMm > 0.05
              ? Math.min(0.92, precipStyle.opacity + (radarFrameIdx % 3) * 0.05)
              : precipStyle.opacity;

          return (
            <g key={cell.cellId}>
              {showPlume && (
                <rect
                  x={rx}
                  y={ry}
                  width={size}
                  height={size}
                  rx={2.5 * invSqrtZoom}
                  fill={pmColor}
                  fillOpacity={0.34}
                  stroke={pmColor}
                  strokeOpacity={0.55}
                  strokeWidth={0.7 * invSqrtZoom}
                />
              )}

              {showClouds && (
                <rect
                  x={rx}
                  y={ry}
                  width={size}
                  height={size}
                  rx={2.5 * invSqrtZoom}
                  fill={cloudStyle.fill}
                  fillOpacity={cloudStyle.opacity}
                  stroke="#E2E8F0"
                  strokeOpacity={step.cloudCoverPct >= 20 ? 0.65 : 0.25}
                  strokeDasharray={step.cloudCoverPct >= 50 ? undefined : `${2 * invSqrtZoom} ${2 * invSqrtZoom}`}
                  strokeWidth={0.8 * invSqrtZoom}
                />
              )}

              {showPrecipRadar && (
                <rect
                  x={rx}
                  y={ry}
                  width={size}
                  height={size}
                  rx={2.5 * invSqrtZoom}
                  fill={rainViewerAvailable ? precipStyle.fill : "#475569"}
                  fillOpacity={rainViewerAvailable ? radarEchoPulse : 0.12}
                  stroke={rainViewerAvailable ? "#38BDF8" : "#94A3B8"}
                  strokeOpacity={rainViewerAvailable ? 0.78 : 0.45}
                  strokeDasharray={rainViewerAvailable ? undefined : `${2.5 * invSqrtZoom} ${2.5 * invSqrtZoom}`}
                  strokeWidth={0.9 * invSqrtZoom}
                />
              )}

              {showTemperature && (
                <g>
                  <rect
                    x={rx}
                    y={ry}
                    width={size}
                    height={size}
                    rx={2.5 * invSqrtZoom}
                    fill={tempColor}
                    fillOpacity={showPlume || showClouds || showPrecipRadar ? 0.26 : 0.48}
                    stroke={tempColor}
                    strokeOpacity={0.85}
                    strokeWidth={0.9 * invSqrtZoom}
                  />
                  <rect
                    x={cx - 8.5 * invSqrtZoom}
                    y={cy - 4.5 * invSqrtZoom}
                    width={17 * invSqrtZoom}
                    height={9 * invSqrtZoom}
                    rx={2 * invSqrtZoom}
                    fill="#0F172A"
                    fillOpacity={0.85}
                  />
                  <text
                    x={cx}
                    y={cy + 2.5 * invSqrtZoom}
                    textAnchor="middle"
                    fontSize={6.8 * invSqrtZoom}
                    fontWeight="700"
                    fill="#F8FAFC"
                  >
                    {Math.round(step.temperatureC)}°
                  </text>
                </g>
              )}

              {showClouds && !showTemperature && (
                <text
                  x={cx}
                  y={cy + (showWind ? 8.5 : 2.5) * invSqrtZoom}
                  textAnchor="middle"
                  fontSize={6.2 * invSqrtZoom}
                  fontWeight="700"
                  fill="#F8FAFC"
                >
                  {Math.round(step.cloudCoverPct)}%
                </text>
              )}
            </g>
          );
        })}

      {/* PM2.5 Atmospheric Radial Plume & Downwind Ellipse */}
      {showPlume && (
        <g>
          <circle
            cx={activeX}
            cy={activeY}
            r={plumeRadius * invSqrtZoom}
            fill="url(#vgPlumeRadial)"
            className="vg-animate-plume"
          />
          <ellipse
            cx={activeX}
            cy={activeY}
            rx={plumeRadius * 1.35 * invSqrtZoom}
            ry={plumeRadius * 0.55 * invSqrtZoom}
            fill={plumeColor}
            fillOpacity="0.18"
            stroke={plumeColor}
            strokeOpacity="0.55"
            strokeWidth={1 / zoom}
            transform={`rotate(${windDeg - 90} ${activeX} ${activeY})`}
          />
        </g>
      )}

      {/* Precipitation Radar Sweep Perimeter */}
      {showPrecipRadar && (
        <circle
          cx={activeX}
          cy={activeY}
          r={cellSize * 1.65}
          fill="none"
          stroke={rainViewerAvailable ? "#38BDF8" : "#94A3B8"}
          strokeOpacity={0.65}
          strokeWidth={1.1 / zoom}
          strokeDasharray={rainViewerAvailable ? undefined : `${4 / zoom} ${4 / zoom}`}
        />
      )}

      {/* Directional Wind Vectors across 9 regional cells (or 6-point fallback before grid loads) */}
      {showWind && (
        <g opacity="0.92">
          {hasGrid
            ? gridCells.map((cell) => {
                const step = resolveCellStep(cell, stepIdx);
                const cellWindDeg = step?.windDirectionDeg ?? windDeg;
                const wx = activeX + (cell.col - 1) * cellSize;
                const wy = activeY + (cell.row - 1) * cellSize;
                const arrowScale = 0.78 * invSqrtZoom;
                return (
                  <g
                    key={`wind-${cell.cellId}`}
                    transform={`translate(${wx}, ${wy}) rotate(${cellWindDeg}) scale(${arrowScale})`}
                  >
                    <line
                      x1={0}
                      y1={7}
                      x2={0}
                      y2={-7}
                      stroke="#38BDF8"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                    />
                    <path
                      d="M -3.5 -3 L 0 -8 L 3.5 -3"
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })
            : (
                [
                  [-24, -18],
                  [24, -18],
                  [-24, 18],
                  [24, 18],
                  [0, -28],
                  [0, 28],
                ] as const
              ).map(([dx, dy], idx) => {
                const wx = activeX + dx * invSqrtZoom;
                const wy = activeY + dy * invSqrtZoom;
                return (
                  <g
                    key={`wind-${idx}`}
                    transform={`translate(${wx}, ${wy}) rotate(${windDeg}) scale(${invSqrtZoom})`}
                  >
                    <line
                      x1={0}
                      y1={8}
                      x2={0}
                      y2={-8}
                      stroke="#38BDF8"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                    <path
                      d="M -3.5 -4 L 0 -9 L 3.5 -4"
                      fill="none"
                      stroke="#38BDF8"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                );
              })}
        </g>
      )}
    </g>
  );
}

interface LegendScaleItem {
  label: string;
  color: string;
}

function LegendScaleRow({
  title,
  items,
  statusNote,
}: {
  title: string;
  items: LegendScaleItem[];
  statusNote?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="font-extrabold text-slate-900">{title}:</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {items.map((item) => (
          <span
            key={`${title}-${item.label}`}
            className="vg-badge inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] font-semibold text-slate-900"
          >
            <span
              className="inline-block h-2.5 w-2.5 rounded-xs border border-slate-700"
              style={{ backgroundColor: item.color }}
              aria-hidden="true"
            />
            {item.label}
          </span>
        ))}
      </div>
      {statusNote && (
        <span className="vg-muted-text text-[11px] font-medium text-slate-700">
          {statusNote}
        </span>
      )}
    </div>
  );
}

const PM25_LEGEND_ITEMS: LegendScaleItem[] = [
  { label: "0–12", color: "#047857" },
  { label: "13–35", color: "#B45309" },
  { label: "36–55", color: "#C2410C" },
  { label: "56–150", color: "#B91C1C" },
  { label: "151+", color: "#881337" },
];

const RAIN_LEGEND_ITEMS: LegendScaleItem[] = [
  { label: "Trace", color: "#38BDF8" },
  { label: "Moderate", color: "#2563EB" },
  { label: "Heavy", color: "#1D4ED8" },
];

const CLOUD_LEGEND_ITEMS: LegendScaleItem[] = [
  { label: "0–20%", color: "#E2E8F0" },
  { label: "21–50%", color: "#CBD5E1" },
  { label: "51–80%", color: "#94A3B8" },
  { label: "81–100%", color: "#F8FAFC" },
];

const TEMP_LEGEND_ITEMS: LegendScaleItem[] = [
  { label: "<5°C", color: "#0284C7" },
  { label: "5–14°C", color: "#0EA5E9" },
  { label: "15–23°C", color: "#10B981" },
  { label: "24–31°C", color: "#D97706" },
  { label: "32°C+", color: "#DC2626" },
];

/**
 * Interactive Smog Map, Multi-Layer Radar & Atmospheric Dispersion Explorer.
 * Dynamically uses Google Maps JS + Air Quality / RainViewer Heatmap tiles when browserApiKey
 * is configured; otherwise renders a zero-key interactive SVG Geo & Wind-Plume Explorer.
 */
export function InteractiveSmogMap({
  report,
  profiles,
  isLoading,
  onSelectCoords,
  onSelectCity,
}: InteractiveSmogMapProps) {
  const [mapsConfig, setMapsConfig] = useState<MapsConfigResponse | null>(null);
  const [googleReady, setGoogleReady] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);

  // Core map layer toggles (initial true states required by E2E suite)
  const [showPlume, setShowPlume] = useState<boolean>(true);
  const [showWind, setShowWind] = useState<boolean>(true);
  const [showFamilyPins, setShowFamilyPins] = useState<boolean>(true);

  // AccuWeather MORE MAPS atmospheric radar overlays
  const [showPrecipRadar, setShowPrecipRadar] = useState<boolean>(false);
  const [showClouds, setShowClouds] = useState<boolean>(false);
  const [showTemperature, setShowTemperature] = useState<boolean>(false);

  // Regional 3x3 radar grid + RainViewer frame state
  const [radarGrid, setRadarGrid] = useState<RadarGridResponse | null>(null);
  const [loadedCoordKey, setLoadedCoordKey] = useState<string>("");
  const [radarError, setRadarError] = useState<string | null>(null);

  // Timeline scrubber state (separated cleanly between Past Radar and +24h Forecast)
  const [preferredMode, setPreferredMode] = useState<TimelineMode>("forecast");
  const [radarFrameIdx, setRadarFrameIdx] = useState<number>(0);
  const [forecastStepIdx, setForecastStepIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const [lastPickedCoords, setLastPickedCoords] = useState<{
    lat: number;
    lon: number;
  } | null>(null);

  const googleContainerRef = useRef<HTMLDivElement | null>(null);
  const googleMapInstanceRef = useRef<InstanceType<
    NonNullable<GoogleMapsNamespace["maps"]>["Map"]
  > | null>(null);
  const googleMarkersRef = useRef<
    Array<InstanceType<NonNullable<GoogleMapsNamespace["maps"]>["Marker"]>>
  >([]);

  const activeLat = report?.lat ?? APP_CONFIG.defaultLat;
  const activeLon = report?.lon ?? APP_CONFIG.defaultLon;
  const activeCity = report?.city ?? APP_CONFIG.defaultCity;
  const roundedLat = Number(activeLat.toFixed(2));
  const roundedLon = Number(activeLon.toFixed(2));
  const coordKey = `${roundedLat.toFixed(2)},${roundedLon.toFixed(2)}`;
  const isRadarLoading = loadedCoordKey !== coordKey;

  useEffect(() => {
    let active = true;
    fetchMapsConfig()
      .then((cfg) => {
        if (!active) return;
        setMapsConfig(cfg);
        if (cfg.interactiveGoogleMaps && cfg.browserApiKey) {
          void loadGoogleMapsJs(cfg.browserApiKey).then((ok) => {
            if (active && ok) setGoogleReady(true);
          });
        }
      })
      .catch(() => {
        if (active) {
          setMapsConfig({
            interactiveGoogleMaps: false,
            browserApiKey: null,
            heatmapTileProxyPath: "/api/maps/aq-tile",
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const keyForRequest = `${roundedLat.toFixed(2)},${roundedLon.toFixed(2)}`;
    fetchRadarGrid(roundedLat, roundedLon)
      .then((data) => {
        if (!active) return;
        setRadarGrid(data);
        setRadarError(null);
        setLoadedCoordKey(keyForRequest);
        setRadarFrameIdx(Math.max(0, data.radarFrames.length - 1));
        setForecastStepIdx(0);
      })
      .catch(() => {
        if (!active) return;
        setRadarGrid(null);
        setRadarError("Regional radar grid unavailable offline.");
        setLoadedCoordKey(keyForRequest);
      });
    return () => {
      active = false;
    };
  }, [roundedLat, roundedLon]);

  const rainViewerAvailable = Boolean(
    radarGrid?.rainViewerAvailable && radarGrid.radarFrames.length > 0,
  );
  const radarFrames = useMemo(
    () => radarGrid?.radarFrames ?? [],
    [radarGrid],
  );
  const forecastLabels = useMemo(
    () =>
      radarGrid?.timelineLabels ?? [
        "Now",
        "+3h",
        "+6h",
        "+9h",
        "+12h",
        "+15h",
        "+18h",
        "+21h",
        "+24h",
      ],
    [radarGrid],
  );

  const hasForecastLayer =
    showPlume || showWind || showClouds || showTemperature;
  const effectiveTimelineMode: TimelineMode =
    showPrecipRadar && rainViewerAvailable
      ? hasForecastLayer
        ? preferredMode
        : "radar"
      : "forecast";

  const safeRadarFrameIdx =
    radarFrames.length > 0
      ? Math.min(radarFrameIdx, radarFrames.length - 1)
      : 0;
  const safeForecastStepIdx =
    forecastLabels.length > 0
      ? Math.min(forecastStepIdx, forecastLabels.length - 1)
      : 0;

  const activeRadarFrame: RadarFrame | null =
    radarFrames[safeRadarFrameIdx] ?? null;

  // Timeline playback loop (only runs when user explicitly presses Play)
  useEffect(() => {
    if (!isPlaying) return;
    if (effectiveTimelineMode === "radar") {
      if (radarFrames.length <= 1) return;
      const timer = window.setInterval(() => {
        setRadarFrameIdx((prev) => (prev + 1) % radarFrames.length);
      }, PLAYBACK_INTERVAL_MS);
      return () => window.clearInterval(timer);
    }

    if (forecastLabels.length <= 1 || !hasForecastLayer) return;
    const timer = window.setInterval(() => {
      setForecastStepIdx((prev) => (prev + 1) % forecastLabels.length);
    }, PLAYBACK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [
    isPlaying,
    effectiveTimelineMode,
    radarFrames.length,
    forecastLabels.length,
    hasForecastLayer,
  ]);

  const pinLocations = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; city: string; lat: number; lon: number; isFamily: boolean }
    >();
    for (const profile of profiles) {
      const id = profile.city.trim().toLowerCase();
      if (!map.has(id)) {
        map.set(id, {
          key: `family-${profile.id}`,
          label: `${profile.city} (Family)`,
          city: profile.city,
          lat: profile.lat,
          lon: profile.lon,
          isFamily: true,
        });
      }
    }
    for (const station of APP_CONFIG.featuredMapStations) {
      const id = station.city.trim().toLowerCase();
      if (!map.has(id)) {
        map.set(id, {
          key: `station-${id}`,
          label: station.city,
          city: station.city,
          lat: station.lat,
          lon: station.lon,
          isFamily: false,
        });
      }
    }
    return Array.from(map.values());
  }, [profiles]);

  // Initialize / update Google Maps instance & pins when live browser key is active
  useEffect(() => {
    if (!googleReady || !googleContainerRef.current || !mapsConfig?.browserApiKey) {
      return;
    }
    const win = window as unknown as { google?: GoogleMapsNamespace };
    const gmaps = win.google?.maps;
    if (!gmaps) return;

    if (!googleMapInstanceRef.current) {
      const map = new gmaps.Map(googleContainerRef.current, {
        center: { lat: activeLat, lng: activeLon },
        zoom: 10,
        mapTypeControl: false,
        streetViewControl: false,
      });
      map.addListener("click", (ev) => {
        if (ev.latLng) {
          const lat = Number(ev.latLng.lat().toFixed(4));
          const lon = Number(ev.latLng.lng().toFixed(4));
          setLastPickedCoords({ lat, lon });
          onSelectCoords(lat, lon);
        }
      });
      googleMapInstanceRef.current = map;
    } else {
      googleMapInstanceRef.current.setCenter({ lat: activeLat, lng: activeLon });
    }

    const map = googleMapInstanceRef.current;
    for (const marker of googleMarkersRef.current) {
      marker.setMap(null);
    }
    googleMarkersRef.current = [];

    const activeMarker = new gmaps.Marker({
      map,
      position: { lat: activeLat, lng: activeLon },
      title: `${activeCity} (Active)`,
    });
    googleMarkersRef.current.push(activeMarker);

    if (showFamilyPins) {
      for (const pin of pinLocations) {
        const marker = new gmaps.Marker({
          map,
          position: { lat: pin.lat, lng: pin.lon },
          title: pin.label,
        });
        marker.addListener("click", () => {
          onSelectCity(pin.city);
        });
        googleMarkersRef.current.push(marker);
      }
    }
  }, [
    googleReady,
    mapsConfig,
    activeLat,
    activeLon,
    activeCity,
    showFamilyPins,
    pinLocations,
    onSelectCoords,
    onSelectCity,
  ]);

  // Update Google Maps tile overlay layers (AQ Heatmap + RainViewer Radar maxZoom <= 7)
  useEffect(() => {
    if (!googleReady || !mapsConfig || !googleMapInstanceRef.current) {
      return;
    }
    const win = window as unknown as { google?: GoogleMapsNamespace };
    const gmaps = win.google?.maps;
    if (!gmaps) return;

    const map = googleMapInstanceRef.current;
    map.overlayMapTypes.clear();

    if (showPlume) {
      const aqLayer = new gmaps.ImageMapType({
        getTileUrl: (coord, z) =>
          `${mapsConfig.heatmapTileProxyPath}/${z}/${coord.x}/${coord.y}`,
        tileSize: new gmaps.Size(256, 256),
        maxZoom: 16,
        minZoom: 2,
        opacity: 0.65,
        name: "Google Air Quality Heatmap",
      });
      map.overlayMapTypes.push(aqLayer);
    }

    if (showPrecipRadar && rainViewerAvailable && activeRadarFrame) {
      const maxRadarZoom = Math.min(activeRadarFrame.maxZoom, 7);
      const currentZoom = map.getZoom?.();
      if (typeof currentZoom === "number" && currentZoom > maxRadarZoom) {
        map.setZoom(maxRadarZoom);
      }
      const radarLayer = new gmaps.ImageMapType({
        getTileUrl: (coord, z) => {
          if (z < 0 || z > maxRadarZoom) return "";
          const tileRange = 1 << z;
          if (coord.y < 0 || coord.y >= tileRange) return "";
          const wrappedX = ((coord.x % tileRange) + tileRange) % tileRange;
          return activeRadarFrame.tileProxyTemplate
            .replace("{z}", String(z))
            .replace("{x}", String(wrappedX))
            .replace("{y}", String(coord.y));
        },
        tileSize: new gmaps.Size(256, 256),
        maxZoom: maxRadarZoom,
        minZoom: 0,
        opacity: 0.72,
        name: "RainViewer Precipitation Radar",
      });
      map.overlayMapTypes.push(radarLayer);
    }
  }, [
    googleReady,
    mapsConfig,
    showPlume,
    showPrecipRadar,
    rainViewerAvailable,
    activeRadarFrame,
  ]);

  const viewBox = useMemo(() => {
    const vbW = WORLD_W / zoom;
    const vbH = WORLD_H / zoom;
    if (zoom <= 1.01) {
      return { x: 0, y: 0, w: WORLD_W, h: WORLD_H };
    }
    const cx = projectLon(activeLon);
    const cy = projectLat(activeLat);
    const x = Math.max(0, Math.min(WORLD_W - vbW, cx - vbW / 2));
    const y = Math.max(0, Math.min(WORLD_H - vbH, cy - vbH / 2));
    return { x, y, w: vbW, h: vbH };
  }, [zoom, activeLat, activeLon]);

  const handleSvgClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const relX = (event.clientX - rect.left) / rect.width;
    const relY = (event.clientY - rect.top) / rect.height;
    const svgX = viewBox.x + relX * viewBox.w;
    const svgY = viewBox.y + relY * viewBox.h;
    const lon = Number(
      Math.max(-180, Math.min(180, (svgX / WORLD_W) * 360 - 180)).toFixed(4),
    );
    const lat = Number(
      Math.max(-85, Math.min(85, 85 - (svgY / WORLD_H) * 170)).toFixed(4),
    );
    setLastPickedCoords({ lat, lon });
    onSelectCoords(lat, lon);
  };

  const centerCell = radarGrid?.gridCells[4] ?? radarGrid?.gridCells[0];
  const centerStep = centerCell
    ? resolveCellStep(centerCell, safeForecastStepIdx)
    : undefined;

  const activePm25 =
    safeForecastStepIdx === 0
      ? (report?.pollutants.pm25 ?? centerStep?.pm25 ?? 45)
      : (centerStep?.pm25 ?? report?.pollutants.pm25 ?? 45);
  const activeWindDeg =
    safeForecastStepIdx === 0
      ? (report?.weather.windDirectionDeg ?? centerStep?.windDirectionDeg ?? 270)
      : (centerStep?.windDirectionDeg ?? report?.weather.windDirectionDeg ?? 270);
  const activeWindKmh =
    safeForecastStepIdx === 0
      ? (report?.weather.windSpeedKmh ?? centerStep?.windSpeedKmh ?? 8)
      : (centerStep?.windSpeedKmh ?? report?.weather.windSpeedKmh ?? 8);

  const aqiMeta = report
    ? getAqiVisualMeta(
        safeForecastStepIdx === 0
          ? report.aqi
          : (centerStep?.usEpaAqi ?? report.aqi),
        report.standard,
        report.category,
      )
    : null;
  const plumeColor =
    safeForecastStepIdx === 0
      ? (aqiMeta?.accentHex ?? getPm25ScaleColor(activePm25))
      : getPm25ScaleColor(activePm25);

  const activeX = projectLon(activeLon);
  const activeY = projectLat(activeLat);
  const plumeRadius = Math.min(64, Math.max(18, 14 + activePm25 * 0.25));
  const googleMapsExternalUrl = `https://www.google.com/maps/search/?api=1&query=${activeLat},${activeLon}`;
  const isGoogleMapsMode = Boolean(
    mapsConfig?.interactiveGoogleMaps && mapsConfig?.browserApiKey && googleReady,
  );

  const regionalSummary = useMemo(
    () => computeRegionalSummary(radarGrid?.gridCells ?? [], safeForecastStepIdx),
    [radarGrid, safeForecastStepIdx],
  );

  const togglePrecipRadar = () => {
    setShowPrecipRadar((prev) => {
      const next = !prev;
      if (next && rainViewerAvailable) {
        setPreferredMode("radar");
      } else if (!next) {
        setPreferredMode("forecast");
      }
      return next;
    });
  };

  const toggleForecastOverlay = (
    setter: React.Dispatch<React.SetStateAction<boolean>>,
  ) => {
    setter((prev) => {
      const next = !prev;
      if (next && (!showPrecipRadar || !rainViewerAvailable)) {
        setPreferredMode("forecast");
      }
      return next;
    });
  };

  const activeTimelineCount =
    effectiveTimelineMode === "radar"
      ? radarFrames.length
      : forecastLabels.length;
  const activeTimelineIndex =
    effectiveTimelineMode === "radar" ? safeRadarFrameIdx : safeForecastStepIdx;

  const handleStepDelta = (delta: number) => {
    setIsPlaying(false);
    if (effectiveTimelineMode === "radar") {
      if (radarFrames.length === 0) return;
      setRadarFrameIdx(
        (prev) => (prev + delta + radarFrames.length) % radarFrames.length,
      );
      return;
    }
    if (forecastLabels.length === 0) return;
    setForecastStepIdx(
      (prev) => (prev + delta + forecastLabels.length) % forecastLabels.length,
    );
  };

  const handleSliderChange = (value: number) => {
    setIsPlaying(false);
    if (effectiveTimelineMode === "radar") {
      setRadarFrameIdx(value);
    } else {
      setForecastStepIdx(value);
    }
  };

  const activeStepLabel =
    effectiveTimelineMode === "radar"
      ? (activeRadarFrame?.label ?? "Now")
      : (forecastLabels[safeForecastStepIdx] ?? "Now");

  return (
    <section
      id="radar-map-section"
      aria-labelledby="interactive-smog-map-heading"
      className="vg-card rounded-2xl border border-slate-300 bg-white p-5 shadow-xs sm:p-6"
    >
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="interactive-smog-map-heading"
              className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:text-xl"
            >
              <MapIcon className="h-5 w-5 text-[#0B4F9C]" aria-hidden="true" />
              Interactive Smog &amp; Wind-Plume Geo Explorer
            </h2>
            <span className="vg-badge rounded-full border border-blue-700 bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-900">
              {isGoogleMapsMode
                ? "Google Maps + AQ & Radar"
                : "VayuGuard Geo Explorer (Zero-Key)"}
            </span>
            {radarGrid && (
              <span className="vg-badge rounded-full border border-slate-400 bg-slate-50 px-2.5 py-0.5 text-xs font-bold text-slate-900">
                {radarGrid.source === "live"
                  ? "Live 3×3 Grid"
                  : radarGrid.source === "partial-fallback"
                    ? "Partial 3×3 Grid"
                    : "Offline Fallback Grid"}
              </span>
            )}
          </div>
          <p className="vg-muted-text mt-1 text-xs text-slate-700 sm:text-sm">
            Click anywhere on the map or select a pin to inspect live atmospheric
            dispersion, RainViewer precipitation radar, cloud cover, and thermal
            plumes.
          </p>
        </div>

        {/* Zoom & External Link */}
        <div className="flex flex-wrap items-center gap-2">
          {!isGoogleMapsMode && (
            <div
              role="group"
              aria-label="Map zoom controls"
              className="inline-flex items-center rounded-lg border border-slate-400 bg-slate-100 p-0.5"
            >
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.max(1, Number((z / 1.5).toFixed(2))))
                }
                disabled={zoom <= 1}
                aria-label="Zoom out map"
                className="rounded-md px-2 py-1.5 text-slate-900 hover:bg-white disabled:opacity-40"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </button>
              <span className="px-2 font-mono text-xs font-bold text-slate-900">
                {zoom.toFixed(1)}x
              </span>
              <button
                type="button"
                onClick={() =>
                  setZoom((z) => Math.min(4, Number((z * 1.5).toFixed(2))))
                }
                disabled={zoom >= 4}
                aria-label="Zoom in map"
                className="rounded-md px-2 py-1.5 text-slate-900 hover:bg-white disabled:opacity-40"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setLastPickedCoords(null);
                }}
                aria-label="Reset map view"
                className="rounded-md px-2 py-1.5 text-slate-900 hover:bg-white"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <a
            href={googleMapsExternalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-lg border border-slate-400 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 transition hover:bg-slate-100"
          >
            Open in Google Maps
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* AccuWeather-Inspired Multi-Layer Strip (MORE MAPS) */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Map overlay layers"
          className="flex flex-wrap items-center gap-2"
        >
          <span className="vg-muted-text inline-flex items-center gap-1 text-xs font-extrabold uppercase tracking-wide text-slate-800">
            <Layers className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
            MORE MAPS:
          </span>

          <button
            type="button"
            aria-pressed={showPlume}
            onClick={() => toggleForecastOverlay(setShowPlume)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
              showPlume
                ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
            }`}
          >
            PM2.5 Plume
          </button>

          <button
            type="button"
            aria-pressed={showWind}
            onClick={() => toggleForecastOverlay(setShowWind)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
              showWind
                ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
            }`}
          >
            Wind Vectors
          </button>

          <button
            type="button"
            aria-pressed={showPrecipRadar}
            onClick={togglePrecipRadar}
            className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
              showPrecipRadar
                ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
            }`}
          >
            <CloudRain className="h-3.5 w-3.5" aria-hidden="true" />
            Precipitation Radar
          </button>

          <button
            type="button"
            aria-pressed={showClouds}
            onClick={() => toggleForecastOverlay(setShowClouds)}
            className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
              showClouds
                ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
            }`}
          >
            <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
            Clouds
          </button>

          <button
            type="button"
            aria-pressed={showTemperature}
            onClick={() => toggleForecastOverlay(setShowTemperature)}
            className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
              showTemperature
                ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
            }`}
          >
            <Thermometer className="h-3.5 w-3.5" aria-hidden="true" />
            Temperature
          </button>

          <button
            type="button"
            aria-pressed={showFamilyPins}
            onClick={() => setShowFamilyPins((f) => !f)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
              showFamilyPins
                ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
            }`}
          >
            Family Pins
          </button>
        </div>

        <div className="vg-muted-text flex items-center gap-3 font-mono text-xs text-slate-800">
          <span className="inline-flex items-center gap-1">
            <Compass className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
            Wind {formatNumber(activeWindKmh, 1)} km/h (
            {report?.weather.windCompass ?? "W"})
          </span>
          <span>
            Active: {activeLat.toFixed(2)}, {activeLon.toFixed(2)}
            {isLoading || isRadarLoading ? " (Updating...)" : ""}
          </span>
        </div>
      </div>

      {/* Map Viewport (kept completely clear of floating overlays so SVG clicks never intercept) */}
      <div className="vg-terminal mt-3 overflow-hidden rounded-xl border border-slate-300 bg-slate-950">
        {isGoogleMapsMode ? (
          <div
            ref={googleContainerRef}
            className="h-[340px] w-full"
            aria-label="Interactive Google Maps Air Quality and Radar viewport"
          />
        ) : (
          <div className="relative">
            <svg
              viewBox={`${viewBox.x.toFixed(2)} ${viewBox.y.toFixed(2)} ${viewBox.w.toFixed(2)} ${viewBox.h.toFixed(2)}`}
              onClick={handleSvgClick}
              role="img"
              aria-label={`Interactive global air quality and wind plume map centered near ${activeCity}. Click coordinates to sample conditions.`}
              className="block h-[300px] w-full cursor-crosshair bg-slate-950 sm:h-[340px]"
            >
              <defs>
                <radialGradient id="vgPlumeRadial" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor={plumeColor} stopOpacity="0.65" />
                  <stop offset="60%" stopColor={plumeColor} stopOpacity="0.24" />
                  <stop offset="100%" stopColor={plumeColor} stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Graticule gridlines */}
              {[-60, -30, 0, 30, 60].map((latLine) => {
                const y = projectLat(latLine);
                return (
                  <line
                    key={`lat-${latLine}`}
                    x1={0}
                    y1={y}
                    x2={WORLD_W}
                    y2={y}
                    stroke="#1E293B"
                    strokeWidth={0.8 / zoom}
                    strokeDasharray={latLine === 0 ? undefined : "4 4"}
                  />
                );
              })}
              {[-120, -60, 0, 60, 120].map((lonLine) => {
                const x = projectLon(lonLine);
                return (
                  <line
                    key={`lon-${lonLine}`}
                    x1={x}
                    y1={0}
                    x2={x}
                    y2={WORLD_H}
                    stroke="#1E293B"
                    strokeWidth={0.8 / zoom}
                    strokeDasharray={lonLine === 0 ? undefined : "4 4"}
                  />
                );
              })}

              {/* Stylized continental landmass polygons */}
              {CONTINENT_SILHOUETTES.map((d, idx) => (
                <path
                  key={`cont-${idx}`}
                  d={d}
                  fill="#1E293B"
                  stroke="#334155"
                  strokeWidth={1.1 / zoom}
                />
              ))}

              {/* Regional 3x3 Overlays (PM2.5, Clouds, Temperature, Precip Radar, Wind) */}
              <RegionalSvgOverlays
                gridCells={radarGrid?.gridCells ?? []}
                stepIdx={safeForecastStepIdx}
                zoom={zoom}
                activeX={activeX}
                activeY={activeY}
                plumeColor={plumeColor}
                plumeRadius={plumeRadius}
                windDeg={activeWindDeg}
                showPlume={showPlume}
                showWind={showWind}
                showPrecipRadar={showPrecipRadar}
                showClouds={showClouds}
                showTemperature={showTemperature}
                rainViewerAvailable={rainViewerAvailable}
                radarFrameIdx={safeRadarFrameIdx}
              />

              {/* Family & Station Pins */}
              {showFamilyPins &&
                pinLocations.map((pin) => {
                  const px = projectLon(pin.lon);
                  const py = projectLat(pin.lat);
                  const isCurrent =
                    pin.city.toLowerCase() === activeCity.toLowerCase();
                  const r = (isCurrent ? 6.5 : 4.5) / Math.sqrt(zoom);
                  return (
                    <g
                      key={pin.key}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectCity(pin.city);
                      }}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={px}
                        cy={py}
                        r={r}
                        fill={
                          isCurrent
                            ? "#FACC15"
                            : pin.isFamily
                              ? "#10B981"
                              : "#60A5FA"
                        }
                        stroke="#0F172A"
                        strokeWidth={1.4 / Math.sqrt(zoom)}
                      />
                      <text
                        x={px + 8 / Math.sqrt(zoom)}
                        y={py + 3 / Math.sqrt(zoom)}
                        fontSize={10 / Math.sqrt(zoom)}
                        fontWeight="700"
                        fill="#F8FAFC"
                      >
                        {pin.city}
                      </text>
                    </g>
                  );
                })}

              {/* Crosshair if user picked arbitrary coordinates */}
              {lastPickedCoords && (
                <g className="pointer-events-none">
                  <circle
                    cx={projectLon(lastPickedCoords.lon)}
                    cy={projectLat(lastPickedCoords.lat)}
                    r={6 / Math.sqrt(zoom)}
                    fill="none"
                    stroke="#FACC15"
                    strokeWidth={1.6 / Math.sqrt(zoom)}
                  />
                </g>
              )}
            </svg>
          </div>
        )}
      </div>

      {/* Synchronized 3x3 Regional Matrix Readout in Google Maps Mode */}
      {isGoogleMapsMode &&
        radarGrid &&
        (showClouds || showTemperature || showPlume || showWind || showPrecipRadar) && (
          <div className="vg-subcard mt-3 rounded-xl border border-slate-300 bg-slate-50 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-900">
              <span>
                Regional 3×3 Sector Snapshot ({activeStepLabel}) around {activeCity}
              </span>
              <span className="vg-muted-text font-mono text-[11px] font-medium text-slate-700">
                ±0.35° (~38 km) Open-Meteo Grid
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {radarGrid.gridCells.map((cell) => {
                const step = resolveCellStep(cell, safeForecastStepIdx);
                if (!step) return null;
                return (
                  <div
                    key={`gmap-cell-${cell.cellId}`}
                    className="vg-subcard rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px]"
                  >
                    <div className="flex items-center justify-between font-bold text-slate-900">
                      <span>{cell.label}</span>
                      <span className="font-mono">
                        {formatNumber(step.temperatureC, 1)}°C
                      </span>
                    </div>
                    <div className="vg-muted-text mt-0.5 flex flex-wrap gap-x-2 font-mono text-slate-700">
                      <span>PM2.5 {formatNumber(step.pm25, 0)}</span>
                      <span>Clouds {Math.round(step.cloudCoverPct)}%</span>
                      <span>Rain {formatNumber(step.precipitationMm, 1)}mm</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

      {/* Play / Pause Timeline Scrubber (Past Radar vs Regional Forecast) */}
      <div className="vg-subcard mt-3 rounded-xl border border-slate-300 bg-slate-50 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {effectiveTimelineMode === "radar" ? (
              <>
                <span className="vg-badge rounded-full border border-blue-700 bg-blue-50 px-2.5 py-0.5 text-xs font-extrabold text-blue-900">
                  Past Radar (-2h .. Now)
                </span>
                <span className="vg-muted-text text-xs font-semibold text-slate-800">
                  {radarGrid?.rainViewerAttribution ?? "RainViewer"} · Frame{" "}
                  <span className="font-mono font-bold text-slate-900">
                    {activeStepLabel}
                  </span>
                </span>
              </>
            ) : (
              <>
                <span className="vg-badge rounded-full border border-slate-500 bg-white px-2.5 py-0.5 text-xs font-extrabold text-slate-900">
                  Regional Forecast (Now .. +24h)
                </span>
                <span className="vg-muted-text font-mono text-xs font-semibold text-slate-800">
                  Step: {activeStepLabel}
                  {centerStep
                    ? ` · PM2.5 ${formatNumber(activePm25, 0)} µg/m³ · ${formatNumber(centerStep.temperatureC, 1)}°C · ${Math.round(centerStep.cloudCoverPct)}% clouds`
                    : ""}
                </span>
              </>
            )}
          </div>

          {/* Mode switch pill when both RainViewer & Forecast overlays are enabled */}
          {showPrecipRadar && rainViewerAvailable && hasForecastLayer && (
            <div
              role="group"
              aria-label="Timeline scrubber mode"
              className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5"
            >
              <button
                type="button"
                aria-pressed={effectiveTimelineMode === "radar"}
                onClick={() => {
                  setIsPlaying(false);
                  setPreferredMode("radar");
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-bold transition ${
                  effectiveTimelineMode === "radar"
                    ? "bg-[#0B4F9C] text-white"
                    : "text-slate-900 hover:bg-slate-100"
                }`}
              >
                Past Radar (-2h .. Now)
              </button>
              <button
                type="button"
                aria-pressed={effectiveTimelineMode === "forecast"}
                onClick={() => {
                  setIsPlaying(false);
                  setPreferredMode("forecast");
                }}
                className={`rounded-md px-2.5 py-1 text-xs font-bold transition ${
                  effectiveTimelineMode === "forecast"
                    ? "bg-[#0B4F9C] text-white"
                    : "text-slate-900 hover:bg-slate-100"
                }`}
              >
                Forecast (Now .. +24h)
              </button>
            </div>
          )}
        </div>

        {/* Honest Offline / Unavailable Notice for RainViewer or Radar Fetch */}
        {((showPrecipRadar && !rainViewerAvailable && !isRadarLoading) ||
          radarError) && (
          <div
            role="status"
            aria-live="polite"
            className="vg-subcard mt-2 flex items-center gap-2 rounded-lg border border-amber-700 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950"
          >
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {radarError ??
                radarGrid?.rainViewerNote ??
                "RainViewer precipitation radar feed is currently offline."}
            </span>
          </div>
        )}

        {/* Playback Controls + Range Scrubber */}
        <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleStepDelta(-1)}
              disabled={activeTimelineCount <= 1}
              aria-label={
                effectiveTimelineMode === "radar"
                  ? "Previous radar frame"
                  : "Previous forecast step"
              }
              className="vg-secondary-btn inline-flex items-center justify-center rounded-lg border border-slate-400 bg-white p-2 text-slate-900 hover:bg-slate-100 disabled:opacity-40"
            >
              <SkipBack className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              disabled={
                activeTimelineCount <= 1 ||
                (effectiveTimelineMode === "forecast" && !hasForecastLayer)
              }
              aria-label={
                isPlaying
                  ? effectiveTimelineMode === "radar"
                    ? "Pause past radar playback"
                    : "Pause forecast timeline playback"
                  : effectiveTimelineMode === "radar"
                    ? "Play past radar playback"
                    : "Play forecast timeline playback"
              }
              className="vg-primary-btn inline-flex items-center gap-1.5 rounded-lg border border-[#0B4F9C] bg-[#0B4F9C] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#083d7a] disabled:opacity-40"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Play
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => handleStepDelta(1)}
              disabled={activeTimelineCount <= 1}
              aria-label={
                effectiveTimelineMode === "radar"
                  ? "Next radar frame"
                  : "Next forecast step"
              }
              className="vg-secondary-btn inline-flex items-center justify-center rounded-lg border border-slate-400 bg-white p-2 text-slate-900 hover:bg-slate-100 disabled:opacity-40"
            >
              <SkipForward className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="min-w-[180px] flex-1">
            <input
              type="range"
              min={0}
              max={Math.max(0, activeTimelineCount - 1)}
              step={1}
              value={activeTimelineIndex}
              disabled={activeTimelineCount <= 1}
              onChange={(e) => handleSliderChange(Number(e.target.value))}
              aria-label={
                effectiveTimelineMode === "radar"
                  ? "Scrub Past Radar (-2h .. Now) frames"
                  : "Scrub Regional Forecast (Now .. +24h) timeline"
              }
              aria-valuetext={`${activeStepLabel} (${formatNumber(activePm25, 0)} µg/m³ PM2.5)`}
              className="h-2 w-full cursor-pointer accent-[#0B4F9C]"
            />
            <div className="vg-muted-text mt-1 flex justify-between font-mono text-[11px] font-semibold text-slate-700">
              {effectiveTimelineMode === "radar" ? (
                <>
                  <span>{radarFrames[0]?.label ?? "-120m"}</span>
                  <span>Past Radar (-2h .. Now)</span>
                  <span>{radarFrames[radarFrames.length - 1]?.label ?? "Now"}</span>
                </>
              ) : (
                <>
                  <span>Now</span>
                  <span>+6h</span>
                  <span>+12h</span>
                  <span>+18h</span>
                  <span>+24h</span>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* AccuWeather-Style Legend Footer & Regional Min/Max Station Summary */}
      <div className="vg-subcard mt-3 space-y-2 rounded-xl border border-slate-300 bg-slate-50/75 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-1.5">
            {showPrecipRadar && (
              <LegendScaleRow
                title="Rain"
                items={RAIN_LEGEND_ITEMS}
                statusNote={
                  rainViewerAvailable
                    ? "RainViewer Universal Blue (past 2h)"
                    : "Offline — no live radar echoes"
                }
              />
            )}
            {showPlume && (
              <LegendScaleRow
                title="PM2.5 µg/m³"
                items={PM25_LEGEND_ITEMS}
                statusNote="US EPA 2024 breaks"
              />
            )}
            {showClouds && (
              <LegendScaleRow
                title="Cloud %"
                items={CLOUD_LEGEND_ITEMS}
                statusNote="Open-Meteo total cloud cover"
              />
            )}
            {showTemperature && (
              <LegendScaleRow
                title="Temp °C"
                items={TEMP_LEGEND_ITEMS}
                statusNote="2 m surface air temp"
              />
            )}
            {!showPrecipRadar && !showPlume && !showClouds && !showTemperature && (
              <p className="vg-muted-text text-xs font-medium text-slate-700">
                Toggle any map layer pill above to inspect atmospheric color scales.
              </p>
            )}
          </div>

          {regionalSummary && (
            <div className="vg-subcard rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs">
              <div className="font-extrabold text-slate-900">
                3×3 Regional Range ({activeStepLabel})
              </div>
              <div className="vg-muted-text mt-1 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[11px] font-semibold text-slate-800">
                <span>
                  PM2.5: {formatNumber(regionalSummary.pm25Min, 0)}–
                  {formatNumber(regionalSummary.pm25Max, 0)} µg/m³
                </span>
                <span>
                  Temp: {formatNumber(regionalSummary.tempMin, 1)}–
                  {formatNumber(regionalSummary.tempMax, 1)}°C
                </span>
                <span>
                  Clouds: {Math.round(regionalSummary.cloudMin)}–
                  {Math.round(regionalSummary.cloudMax)}%
                </span>
                <span>
                  Wind peak: {formatNumber(regionalSummary.windMax, 1)} km/h
                </span>
                {showPrecipRadar && (
                  <span>
                    Precip peak: {formatNumber(regionalSummary.precipMax, 1)} mm
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Keyboard-Accessible Station & Family Pin Selector Strip */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Quick station and family map pins"
        >
          <span className="vg-muted-text inline-flex items-center gap-1 text-xs font-bold text-slate-700">
            <MapPin className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
            Map Pins:
          </span>
          {pinLocations.map((pin) => {
            const isSelected = pin.city.toLowerCase() === activeCity.toLowerCase();
            return (
              <button
                key={pin.key}
                type="button"
                aria-pressed={isSelected}
                onClick={() => {
                  onSelectCity(pin.city);
                  setZoom((prev) => (prev < 1.5 ? 1.5 : prev));
                }}
                className={`rounded-full border px-2.5 py-1 text-xs font-bold transition ${
                  isSelected
                    ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                    : pin.isFamily
                      ? "border-emerald-700 bg-emerald-50 text-emerald-950 hover:bg-emerald-100"
                      : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
                }`}
              >
                {pin.label}
              </button>
            );
          })}
        </div>

        <span className="vg-muted-text inline-flex items-center gap-1 text-xs font-medium text-slate-700">
          <Wind className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
          {lastPickedCoords
            ? `Sampled ${lastPickedCoords.lat.toFixed(2)}, ${lastPickedCoords.lon.toFixed(2)}`
            : "Click map coordinates to sample any location live"}
        </span>
      </div>
    </section>
  );
}
