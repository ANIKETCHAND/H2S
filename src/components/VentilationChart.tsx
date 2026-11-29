"use client";

import React, { useId, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Shield,
  Table2,
  Thermometer,
  Wind,
} from "lucide-react";
import type { AqiStandard, HourlyForecastPoint } from "@/types/contracts";
import {
  WHO_PM25_24H_GUIDELINE,
  clamp,
  computeActivitySafetyMatrix,
  formatNumber,
  getInversionMeta,
  getStandardLabel,
} from "@/utils";

interface VentilationChartProps {
  hourlyForecast: HourlyForecastPoint[];
  standard: AqiStandard;
  bestVentilationWindow: string;
  highContrast?: boolean;
}

type ChartMode = "pm25" | "weather";

function buildSmoothBezierPath<T extends { x: number }>(
  coords: T[],
  getY: (item: T) => number,
  minY: number,
  maxY: number,
): string {
  if (coords.length === 0) return "";
  const first = coords[0];
  if (!first) return "";
  if (coords.length === 1) {
    return `M${first.x.toFixed(1)},${getY(first).toFixed(1)}`;
  }

  let path = `M${first.x.toFixed(1)},${getY(first).toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[Math.max(0, i - 1)] ?? first;
    const p1 = coords[i] ?? first;
    const p2 = coords[i + 1] ?? first;
    const p3 = coords[Math.min(coords.length - 1, i + 2)] ?? p2;

    const y0 = getY(p0);
    const y1 = getY(p1);
    const y2 = getY(p2);
    const y3 = getY(p3);

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = clamp(y1 + (y2 - y0) / 6, minY, maxY);
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = clamp(y2 - (y3 - y1) / 6, minY, maxY);

    path += ` C${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${y2.toFixed(1)}`;
  }
  return path;
}

export function VentilationChart({
  hourlyForecast,
  standard,
  bestVentilationWindow,
  highContrast = false,
}: VentilationChartProps) {
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [chartMode, setChartMode] = useState<ChartMode>("pm25");
  const [showTable, setShowTable] = useState<boolean>(false);
  const [showHourlyCards, setShowHourlyCards] = useState<boolean>(false);
  const scrubberId = useId();

  const points = useMemo(() => hourlyForecast.slice(0, 24), [hourlyForecast]);

  const chartMetrics = useMemo(() => {
    const width = 760;
    const height = 228;
    const padLeft = 46;
    const padRight = 44;
    const padTop = 26;
    const padBottom = 36;
    const plotWidth = width - padLeft - padRight;
    const plotHeight = height - padTop - padBottom;
    const bottomY = padTop + plotHeight;

    // PM2.5 + Inversion bounds
    const maxPm25 = Math.max(
      35,
      ...points.map((p) => p.pm25),
      WHO_PM25_24H_GUIDELINE * 1.4,
    );
    const yMax = Math.ceil(maxPm25 / 10) * 10;

    // Temperature, Wind & Humidity bounds
    const temps = points.map((p) => p.temperatureC ?? 15);
    const tempMin = Math.floor(Math.min(...temps) - 2);
    const tempMax = Math.ceil(Math.max(...temps, tempMin + 6) + 2);
    const windMax = Math.max(20, ...points.map((p) => p.windSpeedKmh ?? 0));

    const coords = points.map((point, index) => {
      const ratioX = points.length > 1 ? index / (points.length - 1) : 0;
      const x = padLeft + ratioX * plotWidth;
      const yPm = padTop + plotHeight - (point.pm25 / yMax) * plotHeight;
      const tempVal = point.temperatureC ?? 15;
      const yTemp =
        padTop +
        plotHeight -
        ((tempVal - tempMin) / Math.max(1, tempMax - tempMin)) * plotHeight;
      const windVal = point.windSpeedKmh ?? 0;
      const yWind = padTop + plotHeight - (windVal / windMax) * plotHeight;
      const humVal = point.humidityPct ?? 50;
      const yHum = padTop + plotHeight - (humVal / 100) * plotHeight;
      return { point, index, x, yPm, yTemp, yWind, yHum };
    });

    const pmLinePath = buildSmoothBezierPath(coords, (c) => c.yPm, padTop, bottomY);
    const pmAreaPath =
      coords.length > 0
        ? `${pmLinePath} L${coords[coords.length - 1]?.x.toFixed(1) ?? padLeft},${bottomY.toFixed(1)} L${coords[0]?.x.toFixed(1) ?? padLeft},${bottomY.toFixed(1)} Z`
        : "";

    const tempLinePath = buildSmoothBezierPath(coords, (c) => c.yTemp, padTop, bottomY);
    const windLinePath = buildSmoothBezierPath(coords, (c) => c.yWind, padTop, bottomY);
    const humLinePath = buildSmoothBezierPath(coords, (c) => c.yHum, padTop, bottomY);

    const whoY = padTop + plotHeight - (WHO_PM25_24H_GUIDELINE / yMax) * plotHeight;

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotWidth,
      plotHeight,
      yMax,
      tempMin,
      tempMax,
      windMax,
      whoY,
      coords,
      pmLinePath,
      pmAreaPath,
      tempLinePath,
      windLinePath,
      humLinePath,
    };
  }, [points]);

  if (points.length === 0) {
    return (
      <div
        id="ventilation-section"
        className="atmos-card atmos-muted scroll-mt-16 p-5 text-sm font-medium"
      >
        Hourly forecast data is currently unavailable for this location.
      </div>
    );
  }

  const safeIndex = Math.min(selectedIndex, points.length - 1);
  const activePoint = points[safeIndex] ?? points[0];
  const activeCoord = chartMetrics.coords[safeIndex];
  const safetyMatrix = activePoint
    ? computeActivitySafetyMatrix(activePoint, standard)
    : null;

  const tempStroke = highContrast ? "#B91C1C" : "#FBBF24";
  const windStroke = highContrast ? "#0B4F9C" : "#7DD3FC";
  const humStroke = highContrast ? "#0F766E" : "#5EEAD4";

  return (
    <div id="ventilation-section" className="atmos-card scroll-mt-16 p-5 sm:p-7">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="atmos-ink flex items-center gap-2 text-base font-extrabold sm:text-lg">
            <Wind
              className={`h-4 w-4 ${highContrast ? "text-black" : "text-amber-300"}`}
              aria-hidden="true"
            />
            24-Hour Clean-Air Ventilation Window Chart
          </h3>
          {activePoint && (
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
              <span className="atmos-ink font-semibold">
                Best: <strong className="font-mono font-extrabold">{bestVentilationWindow}</strong>
              </span>
              <span className="atmos-muted" aria-hidden="true">·</span>
              <span className="vg-muted-text atmos-muted font-mono text-xs font-semibold">
                {activePoint.hourLabel}: {formatNumber(activePoint.pm25, 1)} µg/m³
              </span>
              {chartMode === "pm25" && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span className="atmos-pill px-2 py-0.5 font-semibold">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                    Safe Window
                  </span>
                  <span className="atmos-pill px-2 py-0.5 font-mono font-semibold">
                    WHO 15 µg/m³
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Hourly Chart Mode Toggle */}
          <div
            role="group"
            aria-label="Hourly chart metric mode"
            className="atmos-pill-track max-w-full flex-wrap"
          >
            <button
              type="button"
              aria-pressed={chartMode === "pm25"}
              onClick={() => setChartMode("pm25")}
              className="atmos-pill"
            >
              <Wind className="h-3.5 w-3.5" aria-hidden="true" />
              PM2.5 &amp; Inversion
            </button>
            <button
              type="button"
              aria-pressed={chartMode === "weather"}
              onClick={() => setChartMode("weather")}
              className="atmos-pill"
            >
              <Thermometer className="h-3.5 w-3.5" aria-hidden="true" />
              Temp, Wind &amp; Humidity
            </button>
          </div>

          <button
            type="button"
            aria-expanded={showHourlyCards}
            aria-controls="hourly-cards-accordion-region"
            onClick={() => setShowHourlyCards((prev) => !prev)}
            className="atmos-pill"
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            {showHourlyCards ? "Hide Hourly Cards View" : "Show Hourly Cards View"}
            {showHourlyCards ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            aria-expanded={showTable}
            aria-controls="hourly-forecast-table-region"
            onClick={() => setShowTable((prev) => !prev)}
            className="atmos-pill"
          >
            <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            {showTable ? "Hide Hourly Data Table" : "Show Hourly Data Table"}
          </button>
        </div>
      </div>

      {/* Selected hour readout + frosted Activity Safety Matrix */}
      {activePoint && safetyMatrix && (
        <div
          aria-live="polite"
          className="atmos-card-soft mb-4 space-y-3 p-4 text-xs sm:text-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="atmos-ink font-mono text-sm font-extrabold">
                {activePoint.hourLabel}
              </span>
              <span className="atmos-ink font-bold">
                PM2.5 {formatNumber(activePoint.pm25, 1)} µg/m³
              </span>
              <span className="vg-muted-text atmos-muted">
                AQI ({getStandardLabel(standard)}) {activePoint.aqi}
              </span>
              {typeof activePoint.temperatureC === "number" && (
                <span className="vg-muted-text atmos-muted">
                  {formatNumber(activePoint.temperatureC, 1)}°C
                </span>
              )}
              {typeof activePoint.feelsLikeC === "number" && (
                <span className="vg-muted-text atmos-muted">
                  RealFeel {formatNumber(activePoint.feelsLikeC, 1)}°C
                </span>
              )}
              {typeof activePoint.humidityPct === "number" && (
                <span className="vg-muted-text atmos-muted">
                  RH {Math.round(activePoint.humidityPct)}%
                </span>
              )}
              {typeof activePoint.windGustsKmh === "number" && (
                <span className="vg-muted-text atmos-muted">
                  Gusts {formatNumber(activePoint.windGustsKmh, 1)} km/h
                </span>
              )}
            </div>
            <span
              className={`vg-badge inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                activePoint.ventilationWindowOpen
                  ? "border-emerald-700 bg-emerald-50 text-emerald-900"
                  : "border-amber-700 bg-amber-50 text-amber-900"
              }`}
            >
              {activePoint.ventilationWindowOpen
                ? "Ventilation Open"
                : "Keep Windows Sealed"}
            </span>
          </div>

          <div className="atmos-divider grid grid-cols-2 gap-x-6 gap-y-2.5 border-t pt-3 sm:grid-cols-4">
            <div>
              <span className="vg-muted-text atmos-muted block text-[11px] font-bold uppercase tracking-wider">
                Windows
              </span>
              <span className="atmos-ink mt-0.5 flex items-center gap-1.5 text-xs font-extrabold">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    safetyMatrix.windowsSafe ? "bg-emerald-400" : "bg-amber-400"
                  }`}
                />
                {safetyMatrix.windowsAction}
              </span>
            </div>

            <div>
              <span className="vg-muted-text atmos-muted block text-[11px] font-bold uppercase tracking-wider">
                Walk / Jog
              </span>
              <span className="atmos-ink mt-0.5 flex items-center gap-1.5 text-xs font-extrabold">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    safetyMatrix.walkJogLevel === "ok"
                      ? "bg-emerald-400"
                      : safetyMatrix.walkJogLevel === "caution"
                        ? "bg-amber-400"
                        : "bg-rose-400"
                  }`}
                />
                {safetyMatrix.walkJogAdvice}
              </span>
            </div>

            <div>
              <span className="vg-muted-text atmos-muted flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider">
                <Shield className="h-3 w-3" aria-hidden="true" />
                Mask Grade
              </span>
              <span className="atmos-ink mt-0.5 block text-xs font-extrabold">
                {safetyMatrix.maskGrade}
              </span>
            </div>

            <div>
              <span className="vg-muted-text atmos-muted block text-[11px] font-bold uppercase tracking-wider">
                BLH &amp; Wind
              </span>
              <span className="atmos-ink mt-0.5 block font-mono text-xs font-extrabold">
                {safetyMatrix.dispersionSummary}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Interactive 24h Scrubber */}
      <div className="atmos-card-soft mb-4 flex flex-col gap-1.5 px-3.5 py-2.5 sm:flex-row sm:items-center sm:gap-4">
        <label
          htmlFor={scrubberId}
          className="atmos-ink text-xs font-bold whitespace-nowrap"
        >
          Scrub 24h Window ({activePoint?.hourLabel ?? "00:00"}):
        </label>
        <input
          id={scrubberId}
          type="range"
          min={0}
          max={Math.max(0, points.length - 1)}
          step={1}
          value={safeIndex}
          onChange={(e) => setSelectedIndex(Number(e.target.value))}
          className={`w-full ${highContrast ? "accent-black" : "accent-amber-300"}`}
        />
      </div>

      {/* Weather mode legend */}
      {chartMode === "weather" && (
        <div className="atmos-ink mb-3 flex flex-wrap items-center gap-4 text-xs font-bold">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2 w-4 rounded-full"
              style={{ backgroundColor: tempStroke }}
              aria-hidden="true"
            />
            Temp (°C)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2 w-4 rounded-full"
              style={{ backgroundColor: windStroke }}
              aria-hidden="true"
            />
            Wind (km/h)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2 w-4 rounded-full"
              style={{ backgroundColor: humStroke }}
              aria-hidden="true"
            />
            Humidity (%)
          </span>
        </div>
      )}

      {/* Responsive Samsung One UI Smooth Bezier SVG Chart */}
      <div
        role="region"
        tabIndex={0}
        aria-label="24-hour PM2.5 and ventilation window chart scroll container"
        className="atmos-card-soft w-full overflow-x-auto p-3"
      >
        <svg
          viewBox={`0 0 ${chartMetrics.width} ${chartMetrics.height}`}
          role="img"
          aria-label={
            chartMode === "pm25"
              ? `24-hour PM2.5 and clean-air ventilation window chart. Best window: ${bestVentilationWindow}.`
              : "24-hour temperature, wind speed, and relative humidity chart."
          }
          className="h-auto w-full min-w-[560px]"
        >
          <defs>
            <linearGradient id="vgOneUiWarmStroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#FDE047" />
              <stop offset="55%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#FB923C" />
            </linearGradient>
            <linearGradient id="vgOneUiWarmArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FBBF24" stopOpacity="0.30" />
              <stop offset="70%" stopColor="#FB923C" stopOpacity="0.10" />
              <stop offset="100%" stopColor="#FB923C" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal gridlines */}
          {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
            const y =
              chartMetrics.padTop +
              chartMetrics.plotHeight -
              fraction * chartMetrics.plotHeight;
            const leftVal =
              chartMode === "pm25"
                ? Math.round(fraction * chartMetrics.yMax)
                : Math.round(
                    chartMetrics.tempMin +
                      fraction * (chartMetrics.tempMax - chartMetrics.tempMin),
                  );
            const rightVal = Math.round(fraction * 100);
            return (
              <g key={fraction}>
                <line
                  x1={chartMetrics.padLeft}
                  y1={y}
                  x2={chartMetrics.width - chartMetrics.padRight}
                  y2={y}
                  stroke="currentColor"
                  className="atmos-ink opacity-15"
                  strokeWidth="1"
                />
                <text
                  x={chartMetrics.padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="currentColor"
                  className="atmos-muted"
                  fontFamily="var(--font-mono)"
                >
                  {chartMode === "pm25" ? leftVal : `${leftVal}°`}
                </text>
                {chartMode === "weather" && (
                  <text
                    x={chartMetrics.width - chartMetrics.padRight + 8}
                    y={y + 4}
                    textAnchor="start"
                    fontSize="10.5"
                    fill="currentColor"
                    className="atmos-muted"
                    fontFamily="var(--font-mono)"
                  >
                    {rightVal}%
                  </text>
                )}
              </g>
            );
          })}

          {/* Clean-air ventilation window bands */}
          {chartMode === "pm25" &&
            chartMetrics.coords.map((coord, idx) => {
              if (!coord.point.ventilationWindowOpen) return null;
              const slotWidth =
                points.length > 1
                  ? chartMetrics.plotWidth / (points.length - 1)
                  : chartMetrics.plotWidth;
              const bandX = Math.max(chartMetrics.padLeft, coord.x - slotWidth / 2);
              const bandW = Math.min(
                slotWidth,
                chartMetrics.width - chartMetrics.padRight - bandX,
              );
              return (
                <rect
                  key={`win-${idx}`}
                  x={bandX}
                  y={chartMetrics.padTop}
                  width={bandW}
                  height={chartMetrics.plotHeight}
                  fill={highContrast ? "#10B981" : "#34D399"}
                  fillOpacity={highContrast ? "0.14" : "0.18"}
                />
              );
            })}

          {chartMode === "pm25" ? (
            <>
              {/* WHO 24h PM2.5 guideline dashed line */}
              <line
                x1={chartMetrics.padLeft}
                y1={chartMetrics.whoY}
                x2={chartMetrics.width - chartMetrics.padRight}
                y2={chartMetrics.whoY}
                stroke={highContrast ? "#047857" : "#6EE7B7"}
                strokeWidth="1.5"
                strokeDasharray="6 4"
              />
              <text
                x={chartMetrics.width - chartMetrics.padRight - 4}
                y={Math.max(chartMetrics.padTop + 12, chartMetrics.whoY - 5)}
                textAnchor="end"
                fontSize="10.5"
                fontWeight="700"
                fill="currentColor"
                className="atmos-ink"
              >
                WHO 24h (15 µg/m³)
              </text>

              {/* Smooth Samsung Weather Yellow-to-Orange Bezier Curve & Glow Wash */}
              <path
                d={chartMetrics.pmAreaPath}
                fill={highContrast ? "rgba(0,0,0,0.08)" : "url(#vgOneUiWarmArea)"}
              />
              <path
                d={chartMetrics.pmLinePath}
                fill="none"
                stroke={highContrast ? "#000000" : "url(#vgOneUiWarmStroke)"}
                strokeWidth="3.2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          ) : (
            <>
              <path
                d={chartMetrics.humLinePath}
                fill="none"
                stroke={humStroke}
                strokeWidth="2.2"
                strokeDasharray="5 4"
                strokeLinecap="round"
              />
              <path
                d={chartMetrics.windLinePath}
                fill="none"
                stroke={windStroke}
                strokeWidth="2.6"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <path
                d={chartMetrics.tempLinePath}
                fill="none"
                stroke={tempStroke}
                strokeWidth="3"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          )}

          {/* Selected vertical guide */}
          {activeCoord && (
            <line
              x1={activeCoord.x}
              y1={chartMetrics.padTop}
              x2={activeCoord.x}
              y2={chartMetrics.padTop + chartMetrics.plotHeight}
              stroke="currentColor"
              className="atmos-ink opacity-45"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          )}

          {/* Interactive nodes and sparse x-axis labels */}
          {chartMetrics.coords.map((coord, idx) => {
            const isSelected = idx === safeIndex;
            const showLabel = idx % 3 === 0 || idx === points.length - 1;
            const nodeY = chartMode === "pm25" ? coord.yPm : coord.yTemp;
            const nodeColor = highContrast
              ? "#000000"
              : chartMode === "pm25"
                ? coord.point.ventilationWindowOpen
                  ? "#6EE7B7"
                  : "#FBBF24"
                : tempStroke;
            return (
              <g key={coord.point.timestampIso + idx}>
                {showLabel && (
                  <text
                    x={coord.x}
                    y={chartMetrics.height - 10}
                    textAnchor="middle"
                    fontSize="11"
                    fill="currentColor"
                    className="atmos-muted"
                    fontFamily="var(--font-mono)"
                  >
                    {coord.point.hourLabel}
                  </text>
                )}
                <circle
                  cx={coord.x}
                  cy={nodeY}
                  r={isSelected ? 6.5 : 3.5}
                  fill={nodeColor}
                  stroke={highContrast ? "#FFFFFF" : "#0F172A"}
                  strokeWidth={isSelected ? "2.5" : "1.5"}
                  className="cursor-pointer"
                  onClick={() => setSelectedIndex(idx)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Keyboard-accessible hour inspector buttons */}
      <div
        className="mt-3 flex flex-wrap gap-1.5"
        role="group"
        aria-label="Inspect forecast hour"
      >
        {points.map((point, idx) => {
          const isSelected = idx === safeIndex;
          return (
            <button
              key={`btn-${point.timestampIso}-${idx}`}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedIndex(idx)}
              className="atmos-pill px-2.5 py-1 font-mono text-[11px]"
            >
              {point.ventilationWindowOpen && !isSelected && (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-full bg-emerald-400"
                />
              )}
              {point.hourLabel}
            </button>
          );
        })}
      </div>

      {/* Expandable Hourly Cards View (synced with 24h scrubber) */}
      {showHourlyCards && (
        <div
          id="hourly-cards-accordion-region"
          role="region"
          aria-label="24-hour hourly forecast cards"
          className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
        >
          {points.map((point, idx) => {
            const isSelected = idx === safeIndex;
            const invMeta = getInversionMeta(point.inversionRisk);
            return (
              <button
                key={`card-${point.timestampIso}-${idx}`}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedIndex(idx)}
                className={`atmos-card-soft flex flex-col justify-between p-3.5 text-left transition ${
                  isSelected
                    ? highContrast
                      ? "ring-2 ring-black"
                      : "ring-2 ring-amber-300"
                    : ""
                }`}
              >
                <div className="atmos-divider flex w-full items-center justify-between gap-2 border-b pb-2">
                  <span className="atmos-ink font-mono text-sm font-extrabold">
                    {point.hourLabel}
                  </span>
                  <span
                    className={`vg-badge rounded-full border px-2 py-0.5 text-[10px] font-bold ${invMeta.classes}`}
                  >
                    AQI {point.aqi} · {formatNumber(point.pm25, 1)} µg/m³
                  </span>
                </div>

                <div className="mt-2.5 grid w-full grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                  <div>
                    <span className="vg-muted-text atmos-muted font-semibold">Temp </span>
                    <span className="atmos-ink font-mono font-bold">
                      {typeof point.temperatureC === "number"
                        ? `${formatNumber(point.temperatureC, 1)}°C`
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="vg-muted-text atmos-muted font-semibold">RealFeel </span>
                    <span className="atmos-ink font-mono font-bold">
                      {typeof point.feelsLikeC === "number"
                        ? `${formatNumber(point.feelsLikeC, 1)}°C`
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="vg-muted-text atmos-muted font-semibold">Wind </span>
                    <span className="atmos-ink font-mono font-bold">
                      {typeof point.windSpeedKmh === "number"
                        ? formatNumber(point.windSpeedKmh, 0)
                        : "—"}
                      {typeof point.windGustsKmh === "number"
                        ? `/${formatNumber(point.windGustsKmh, 0)} km/h`
                        : " km/h"}
                    </span>
                  </div>
                  <div>
                    <span className="vg-muted-text atmos-muted font-semibold">Dew Pt </span>
                    <span className="atmos-ink font-mono font-bold">
                      {typeof point.dewPointC === "number"
                        ? `${formatNumber(point.dewPointC, 1)}°C`
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="vg-muted-text atmos-muted font-semibold">UV </span>
                    <span className="atmos-ink font-mono font-bold">
                      {typeof point.uvIndex === "number"
                        ? formatNumber(point.uvIndex, 1)
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="vg-muted-text atmos-muted font-semibold">Clouds </span>
                    <span className="atmos-ink font-mono font-bold">
                      {typeof point.cloudCoverPct === "number"
                        ? `${Math.round(point.cloudCoverPct)}%`
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="vg-muted-text atmos-muted font-semibold">Vis </span>
                    <span className="atmos-ink font-mono font-bold">
                      {typeof point.visibilityKm === "number"
                        ? `${formatNumber(point.visibilityKm, 1)} km`
                        : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="vg-muted-text atmos-muted font-semibold">RH </span>
                    <span className="atmos-ink font-mono font-bold">
                      {typeof point.humidityPct === "number"
                        ? `${Math.round(point.humidityPct)}%`
                        : "—"}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Toggleable accessible HTML table */}
      {showTable && (
        <div
          id="hourly-forecast-table-region"
          role="region"
          tabIndex={0}
          aria-label="24-hour hourly forecast table container"
          className="atmos-card-soft mt-4 overflow-x-auto"
        >
          <table
            aria-label="24-hour hourly air quality and ventilation forecast"
            className="w-full border-collapse text-left text-xs sm:text-sm"
          >
            <thead className="atmos-ink bg-white/10">
              <tr>
                <th scope="col" className="atmos-divider border-b px-3 py-2.5 font-bold">
                  Hour
                </th>
                <th scope="col" className="atmos-divider border-b px-3 py-2.5 font-bold">
                  AQI
                </th>
                <th scope="col" className="atmos-divider border-b px-3 py-2.5 font-bold">
                  PM2.5 (µg/m³)
                </th>
                <th scope="col" className="atmos-divider border-b px-3 py-2.5 font-bold">
                  PM10 (µg/m³)
                </th>
                <th scope="col" className="atmos-divider border-b px-3 py-2.5 font-bold">
                  Inversion Risk
                </th>
                <th scope="col" className="atmos-divider border-b px-3 py-2.5 font-bold">
                  Wind / BLH
                </th>
                <th scope="col" className="atmos-divider border-b px-3 py-2.5 font-bold">
                  Ventilation
                </th>
              </tr>
            </thead>
            <tbody className="atmos-divider divide-y">
              {points.map((point, idx) => {
                const invMeta = getInversionMeta(point.inversionRisk);
                return (
                  <tr
                    key={`row-${point.timestampIso}-${idx}`}
                    className="atmos-divider odd:bg-transparent even:bg-white/[0.04]"
                  >
                    <td className="atmos-ink px-3 py-2 font-mono font-semibold">
                      {point.hourLabel}
                    </td>
                    <td className="atmos-ink px-3 py-2 font-mono font-bold">
                      {point.aqi}
                    </td>
                    <td className="atmos-ink px-3 py-2 font-mono">
                      {formatNumber(point.pm25, 1)}
                    </td>
                    <td className="atmos-ink px-3 py-2 font-mono">
                      {formatNumber(point.pm10, 1)}
                    </td>
                    <td className="atmos-ink px-3 py-2">{invMeta.label}</td>
                    <td className="atmos-muted px-3 py-2 font-mono">
                      {typeof point.windSpeedKmh === "number"
                        ? `${formatNumber(point.windSpeedKmh, 1)} km/h`
                        : "—"}
                      {typeof point.boundaryLayerHeightM === "number"
                        ? ` · ${Math.round(point.boundaryLayerHeightM)} m`
                        : ""}
                    </td>
                    <td className="px-3 py-2 font-semibold">
                      <span
                        className={`vg-badge inline-flex rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                          point.ventilationWindowOpen
                            ? "border-emerald-700 bg-emerald-50 text-emerald-900"
                            : "border-amber-700 bg-amber-50 text-amber-900"
                        }`}
                      >
                        {point.ventilationWindowOpen ? "Open Window" : "Keep Sealed"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
