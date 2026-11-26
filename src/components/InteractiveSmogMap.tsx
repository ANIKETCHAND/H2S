"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Compass,
  ExternalLink,
  Layers,
  Map as MapIcon,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Wind,
} from "lucide-react";
import { APP_CONFIG } from "@/config/app.config";
import type {
  AirQualityReport,
  HouseholdProfile,
  MapsConfigResponse,
} from "@/types/contracts";
import { formatNumber, getAqiVisualMeta } from "@/utils";
import { fetchMapsConfig } from "@/components/api";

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

/**
 * Interactive Smog Map & Atmospheric Dispersion Explorer.
 * Dynamically uses Google Maps JS + Air Quality Heatmap tiles when browserApiKey
 * is configured; otherwise renders a crisp zero-key interactive SVG Geo & Wind-Plume Explorer.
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
  const [showPlume, setShowPlume] = useState<boolean>(true);
  const [showWind, setShowWind] = useState<boolean>(true);
  const [showFamilyPins, setShowFamilyPins] = useState<boolean>(true);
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

  const activeLat = report?.lat ?? APP_CONFIG.defaultLat;
  const activeLon = report?.lon ?? APP_CONFIG.defaultLon;
  const activeCity = report?.city ?? APP_CONFIG.defaultCity;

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

  // Initialize / update Google Maps instance when live browser key is active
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
  }, [
    googleReady,
    mapsConfig,
    activeLat,
    activeLon,
    activeCity,
    showFamilyPins,
    showPlume,
    pinLocations,
    onSelectCoords,
    onSelectCity,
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
    const lon = Number((((svgX / WORLD_W) * 360) - 180).toFixed(4));
    const lat = Number((85 - (svgY / WORLD_H) * 170).toFixed(4));
    setLastPickedCoords({ lat, lon });
    onSelectCoords(lat, lon);
  };

  const aqiMeta = report
    ? getAqiVisualMeta(report.aqi, report.standard, report.category)
    : null;
  const plumeColor = aqiMeta?.accentHex ?? "#0B4F9C";
  const activeX = projectLon(activeLon);
  const activeY = projectLat(activeLat);
  const windDeg = report?.weather.windDirectionDeg ?? 270;
  const windKmh = report?.weather.windSpeedKmh ?? 8;
  const pm25 = report?.pollutants.pm25 ?? 45;
  const plumeRadius = Math.min(64, Math.max(18, 14 + pm25 * 0.25));
  const googleMapsExternalUrl = `https://www.google.com/maps/search/?api=1&query=${activeLat},${activeLon}`;
  const isGoogleMapsMode = Boolean(
    mapsConfig?.interactiveGoogleMaps && mapsConfig?.browserApiKey && googleReady,
  );

  return (
    <section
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
                ? "Google Maps + AQ Heatmap"
                : "VayuGuard Geo Explorer (Zero-Key)"}
            </span>
          </div>
          <p className="vg-muted-text mt-1 text-xs text-slate-700 sm:text-sm">
            Click anywhere on the map or select a family/station pin to inspect live
            weather, boundary-layer inversion risk, and PM2.5 plume dispersion.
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
                onClick={() => setZoom((z) => Math.max(1, Number((z / 1.5).toFixed(2))))}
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
                onClick={() => setZoom((z) => Math.min(4, Number((z * 1.5).toFixed(2))))}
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

      {/* Layer Toggles */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Map overlay layers"
          className="flex flex-wrap items-center gap-2"
        >
          <span className="vg-muted-text inline-flex items-center gap-1 text-xs font-bold text-slate-700">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            Layers:
          </span>
          <button
            type="button"
            aria-pressed={showPlume}
            onClick={() => setShowPlume((p) => !p)}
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
            onClick={() => setShowWind((w) => !w)}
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
            Wind {formatNumber(windKmh, 1)} km/h ({report?.weather.windCompass ?? "W"})
          </span>
          <span>
            Active: {activeLat.toFixed(2)}, {activeLon.toFixed(2)}
            {isLoading ? " (Updating...)" : ""}
          </span>
        </div>
      </div>

      {/* Map Viewport */}
      <div className="vg-terminal mt-3 overflow-hidden rounded-xl border border-slate-300 bg-slate-950">
        {isGoogleMapsMode ? (
          <div
            ref={googleContainerRef}
            className="h-[340px] w-full"
            aria-label="Interactive Google Maps Air Quality viewport"
          />
        ) : (
          <div className="relative">
            <svg
              viewBox={`${viewBox.x.toFixed(2)} ${viewBox.y.toFixed(2)} ${viewBox.w.toFixed(2)} ${viewBox.h.toFixed(2)}`}
              onClick={handleSvgClick}
              role="img"
              aria-label={`Interactive global air quality and wind plume map centered near ${activeCity}. Click coordinates to sample telemetry.`}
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

              {/* PM2.5 Atmospheric Plume Layer */}
              {showPlume && (
                <g>
                  <circle
                    cx={activeX}
                    cy={activeY}
                    r={plumeRadius / Math.sqrt(zoom)}
                    fill="url(#vgPlumeRadial)"
                    className="vg-animate-plume"
                  />
                  {/* Downwind dispersion ellipse */}
                  <ellipse
                    cx={activeX}
                    cy={activeY}
                    rx={(plumeRadius * 1.35) / Math.sqrt(zoom)}
                    ry={(plumeRadius * 0.55) / Math.sqrt(zoom)}
                    fill={plumeColor}
                    fillOpacity="0.18"
                    stroke={plumeColor}
                    strokeOpacity="0.55"
                    strokeWidth={1 / zoom}
                    transform={`rotate(${windDeg - 90} ${activeX} ${activeY})`}
                  />
                </g>
              )}

              {/* Directional Wind Vectors */}
              {showWind && (
                <g opacity="0.88">
                  {(
                    [
                      [-24, -18],
                      [24, -18],
                      [-24, 18],
                      [24, 18],
                      [0, -28],
                      [0, 28],
                    ] as const
                  ).map(([dx, dy], idx) => {
                    const wx = activeX + dx / Math.sqrt(zoom);
                    const wy = activeY + dy / Math.sqrt(zoom);
                    const scale = 1 / Math.sqrt(zoom);
                    return (
                      <g
                        key={`wind-${idx}`}
                        transform={`translate(${wx}, ${wy}) rotate(${windDeg}) scale(${scale})`}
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
                <g>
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
