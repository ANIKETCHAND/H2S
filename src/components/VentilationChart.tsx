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
  computeActivitySafetyMatrix,
  formatNumber,
  getInversionMeta,
  getStandardLabel,
} from "@/utils";

interface VentilationChartProps {
  hourlyForecast: HourlyForecastPoint[];
  standard: AqiStandard;
  bestVentilationWindow: string;
}

type ChartMode = "pm25" | "weather";

export function VentilationChart({
  hourlyForecast,
  standard,
  bestVentilationWindow,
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
    const padRight = 40;
    const padTop = 24;
    const padBottom = 38;
    const plotWidth = width - padLeft - padRight;
    const plotHeight = height - padTop - padBottom;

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

    const buildLine = (selector: (c: (typeof coords)[number]) => number) =>
      coords
        .map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${selector(c).toFixed(1)}`)
        .join(" ");

    const pmLinePath = buildLine((c) => c.yPm);
    const pmAreaPath =
      coords.length > 0
        ? `${pmLinePath} L${coords[coords.length - 1]?.x.toFixed(1) ?? padLeft},${(
            padTop + plotHeight
          ).toFixed(1)} L${coords[0]?.x.toFixed(1) ?? padLeft},${(
            padTop + plotHeight
          ).toFixed(1)} Z`
        : "";

    const tempLinePath = buildLine((c) => c.yTemp);
    const windLinePath = buildLine((c) => c.yWind);
    const humLinePath = buildLine((c) => c.yHum);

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
        className="vg-subcard rounded-xl border border-slate-300 bg-slate-50 p-4 text-sm text-slate-700"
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

  return (
    <div
      id="ventilation-section"
      className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/70 p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 sm:text-base">
            <Wind className="h-4 w-4 text-[#0B4F9C]" aria-hidden="true" />
            24-Hour Clean-Air Ventilation Window Chart
          </h3>
          <p className="vg-muted-text text-xs text-slate-700">
            {chartMode === "pm25"
              ? `Green vertical bands mark safer ventilation hours (${bestVentilationWindow}). Dashed line shows WHO 24h PM2.5 guideline (15 µg/m³).`
              : "Tracks 24-hour temperature (°C), wind dispersion (km/h), and relative humidity (%) synced to the scrubber."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Hourly Chart Mode Toggle */}
          <div
            role="group"
            aria-label="Hourly chart metric mode"
            className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5"
          >
            <button
              type="button"
              aria-pressed={chartMode === "pm25"}
              onClick={() => setChartMode("pm25")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition ${
                chartMode === "pm25"
                  ? "bg-[#0B4F9C] text-white"
                  : "text-slate-800 hover:bg-slate-100"
              }`}
            >
              <Wind className="h-3.5 w-3.5" aria-hidden="true" />
              PM2.5 &amp; Inversion
            </button>
            <button
              type="button"
              aria-pressed={chartMode === "weather"}
              onClick={() => setChartMode("weather")}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-bold transition ${
                chartMode === "weather"
                  ? "bg-[#0B4F9C] text-white"
                  : "text-slate-800 hover:bg-slate-100"
              }`}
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
            className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-lg border border-slate-400 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 transition hover:bg-slate-100"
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
            className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-lg border border-slate-400 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 transition hover:bg-slate-100"
          >
            <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            {showTable ? "Hide Hourly Data Table" : "Show Hourly Data Table"}
          </button>
        </div>
      </div>

      {/* Selected hour live readout + Activity Safety Matrix */}
      {activePoint && safetyMatrix && (
        <div
          aria-live="polite"
          className="vg-subcard mb-3 space-y-2.5 rounded-xl border border-slate-300 bg-white p-3 text-xs sm:text-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono font-extrabold text-slate-900">
                {activePoint.hourLabel}
              </span>
              <span className="font-semibold text-slate-900">
                PM2.5: {formatNumber(activePoint.pm25, 1)} µg/m³
              </span>
              <span className="vg-muted-text text-slate-700">
                AQI ({getStandardLabel(standard)}): {activePoint.aqi}
              </span>
              {typeof activePoint.temperatureC === "number" && (
                <span className="vg-muted-text text-slate-700">
                  Temp: {formatNumber(activePoint.temperatureC, 1)}°C
                </span>
              )}
              {typeof activePoint.feelsLikeC === "number" && (
                <span className="vg-muted-text text-slate-700">
                  RealFeel: {formatNumber(activePoint.feelsLikeC, 1)}°C
                </span>
              )}
              {typeof activePoint.humidityPct === "number" && (
                <span className="vg-muted-text text-slate-700">
                  RH: {Math.round(activePoint.humidityPct)}%
                </span>
              )}
              {typeof activePoint.windGustsKmh === "number" && (
                <span className="vg-muted-text text-slate-700">
                  Gusts: {formatNumber(activePoint.windGustsKmh, 1)} km/h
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

          {/* Live Activity Safety Matrix */}
          <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-2.5 sm:grid-cols-4">
            <div className="vg-subcard rounded-lg border border-slate-200 bg-slate-50 p-2">
              <span className="vg-muted-text block text-[11px] font-bold uppercase text-slate-700">
                Windows
              </span>
              <span
                className={`mt-0.5 block text-xs font-extrabold ${
                  safetyMatrix.windowsSafe ? "text-emerald-900" : "text-amber-900"
                }`}
              >
                {safetyMatrix.windowsAction}
              </span>
            </div>

            <div className="vg-subcard rounded-lg border border-slate-200 bg-slate-50 p-2">
              <span className="vg-muted-text block text-[11px] font-bold uppercase text-slate-700">
                Walk / Jog
              </span>
              <span
                className={`mt-0.5 block text-xs font-extrabold ${
                  safetyMatrix.walkJogLevel === "ok"
                    ? "text-emerald-900"
                    : safetyMatrix.walkJogLevel === "caution"
                      ? "text-amber-900"
                      : "text-red-900"
                }`}
              >
                {safetyMatrix.walkJogAdvice}
              </span>
            </div>

            <div className="vg-subcard rounded-lg border border-slate-200 bg-slate-50 p-2">
              <span className="vg-muted-text flex items-center gap-1 text-[11px] font-bold uppercase text-slate-700">
                <Shield className="h-3 w-3 text-[#0B4F9C]" aria-hidden="true" />
                Mask Grade
              </span>
              <span className="mt-0.5 block text-xs font-extrabold text-slate-900">
                {safetyMatrix.maskGrade}
              </span>
            </div>

            <div className="vg-subcard rounded-lg border border-slate-200 bg-slate-50 p-2">
              <span className="vg-muted-text block text-[11px] font-bold uppercase text-slate-700">
                BLH &amp; Wind
              </span>
              <span className="mt-0.5 block font-mono text-xs font-extrabold text-slate-900">
                {safetyMatrix.dispersionSummary}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Interactive 24h Scrubber */}
      <div className="mb-3 flex flex-col gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 sm:flex-row sm:items-center sm:gap-4">
        <label
          htmlFor={scrubberId}
          className="text-xs font-bold whitespace-nowrap text-slate-900"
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
          className="w-full accent-[#0B4F9C]"
        />
      </div>

      {/* Weather mode legend */}
      {chartMode === "weather" && (
        <div className="mb-2 flex flex-wrap items-center gap-4 text-xs font-bold text-slate-800">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-5 rounded-full bg-[#B91C1C]" aria-hidden="true" />
            Temp (°C)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-5 rounded-full bg-[#0B4F9C]" aria-hidden="true" />
            Wind (km/h)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-5 rounded-full bg-[#0F766E]" aria-hidden="true" />
            Humidity (%)
          </span>
        </div>
      )}

      {/* Responsive SVG chart */}
      <div
        role="region"
        tabIndex={0}
        aria-label="24-hour PM2.5 and ventilation window chart scroll container"
        className="w-full overflow-x-auto"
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
            <linearGradient id="vgPmAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0B4F9C" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#0B4F9C" stopOpacity="0.03" />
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
                  stroke="#CBD5E1"
                  strokeWidth="1"
                />
                <text
                  x={chartMetrics.padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="11"
                  fill="#334155"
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
                    fill="#334155"
                    fontFamily="var(--font-mono)"
                  >
                    {rightVal}%
                  </text>
                )}
              </g>
            );
          })}

          {/* Green shaded bands for clean-air ventilation windows */}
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
                  fill="#10B981"
                  fillOpacity="0.16"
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
                stroke="#047857"
                strokeWidth="1.5"
                strokeDasharray="6 4"
              />
              <text
                x={chartMetrics.width - chartMetrics.padRight - 4}
                y={Math.max(chartMetrics.padTop + 12, chartMetrics.whoY - 5)}
                textAnchor="end"
                fontSize="10.5"
                fontWeight="700"
                fill="#065F46"
              >
                WHO 24h (15 µg/m³)
              </text>

              {/* PM2.5 curve area and stroke */}
              <path d={chartMetrics.pmAreaPath} fill="url(#vgPmAreaGrad)" />
              <path
                d={chartMetrics.pmLinePath}
                fill="none"
                stroke="#0B4F9C"
                strokeWidth="2.75"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </>
          ) : (
            <>
              <path
                d={chartMetrics.humLinePath}
                fill="none"
                stroke="#0F766E"
                strokeWidth="2"
                strokeDasharray="5 4"
                strokeLinecap="round"
              />
              <path
                d={chartMetrics.windLinePath}
                fill="none"
                stroke="#0B4F9C"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              <path
                d={chartMetrics.tempLinePath}
                fill="none"
                stroke="#B91C1C"
                strokeWidth="2.75"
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
              stroke="#0F172A"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          )}

          {/* Interactive nodes and sparse x-axis labels */}
          {chartMetrics.coords.map((coord, idx) => {
            const isSelected = idx === safeIndex;
            const showLabel = idx % 3 === 0 || idx === points.length - 1;
            const nodeY = chartMode === "pm25" ? coord.yPm : coord.yTemp;
            const nodeColor =
              chartMode === "pm25"
                ? coord.point.ventilationWindowOpen
                  ? "#047857"
                  : coord.point.inversionRisk === "severe" ||
                      coord.point.inversionRisk === "high"
                    ? "#B45309"
                    : "#0B4F9C"
                : "#B91C1C";
            return (
              <g key={coord.point.timestampIso + idx}>
                {showLabel && (
                  <text
                    x={coord.x}
                    y={chartMetrics.height - 12}
                    textAnchor="middle"
                    fontSize="11"
                    fill="#334155"
                    fontFamily="var(--font-mono)"
                  >
                    {coord.point.hourLabel}
                  </text>
                )}
                <circle
                  cx={coord.x}
                  cy={nodeY}
                  r={isSelected ? 6.5 : 4}
                  fill={nodeColor}
                  stroke="#FFFFFF"
                  strokeWidth="2"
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
        className="mt-2 flex flex-wrap gap-1"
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
              className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold transition ${
                isSelected
                  ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                  : point.ventilationWindowOpen
                    ? "border-emerald-700 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                    : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100"
              }`}
            >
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
                className={`vg-subcard flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                  isSelected
                    ? "border-2 border-[#0B4F9C] bg-blue-50/70"
                    : "border-slate-300 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2 border-b border-slate-200 pb-2">
                  <span className="font-mono text-sm font-extrabold text-slate-900">
                    {point.hourLabel}
                  </span>
                  <span
                    className={`vg-badge rounded-full border px-2 py-0.5 text-[10px] font-bold ${invMeta.classes}`}
                  >
                    AQI {point.aqi} · PM2.5 {formatNumber(point.pm25, 1)}
                  </span>
                </div>

                <div className="mt-2 grid w-full grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
                  <div className="text-slate-800">
                    <span className="vg-muted-text font-semibold text-slate-700">Temp: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {typeof point.temperatureC === "number"
                        ? `${formatNumber(point.temperatureC, 1)}°C`
                        : "—"}
                    </span>
                  </div>
                  <div className="text-slate-800">
                    <span className="vg-muted-text font-semibold text-slate-700">RealFeel: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {typeof point.feelsLikeC === "number"
                        ? `${formatNumber(point.feelsLikeC, 1)}°C`
                        : "—"}
                    </span>
                  </div>
                  <div className="text-slate-800">
                    <span className="vg-muted-text font-semibold text-slate-700">Wind/Gust: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {typeof point.windSpeedKmh === "number"
                        ? formatNumber(point.windSpeedKmh, 0)
                        : "—"}
                      {typeof point.windGustsKmh === "number"
                        ? `/${formatNumber(point.windGustsKmh, 0)} km/h`
                        : " km/h"}
                    </span>
                  </div>
                  <div className="text-slate-800">
                    <span className="vg-muted-text font-semibold text-slate-700">Dew Pt: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {typeof point.dewPointC === "number"
                        ? `${formatNumber(point.dewPointC, 1)}°C`
                        : "—"}
                    </span>
                  </div>
                  <div className="text-slate-800">
                    <span className="vg-muted-text font-semibold text-slate-700">UV: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {typeof point.uvIndex === "number"
                        ? formatNumber(point.uvIndex, 1)
                        : "—"}
                    </span>
                  </div>
                  <div className="text-slate-800">
                    <span className="vg-muted-text font-semibold text-slate-700">Clouds: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {typeof point.cloudCoverPct === "number"
                        ? `${Math.round(point.cloudCoverPct)}%`
                        : "—"}
                    </span>
                  </div>
                  <div className="text-slate-800">
                    <span className="vg-muted-text font-semibold text-slate-700">Vis: </span>
                    <span className="font-mono font-bold text-slate-900">
                      {typeof point.visibilityKm === "number"
                        ? `${formatNumber(point.visibilityKm, 1)} km`
                        : "—"}
                    </span>
                  </div>
                  <div className="text-slate-800">
                    <span className="vg-muted-text font-semibold text-slate-700">Humidity: </span>
                    <span className="font-mono font-bold text-slate-900">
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
          className="mt-4 overflow-x-auto"
        >
          <table
            aria-label="24-hour hourly air quality and ventilation forecast"
            className="w-full border-collapse rounded-lg border border-slate-300 bg-white text-left text-xs sm:text-sm"
          >
            <thead className="bg-slate-100 text-slate-900">
              <tr>
                <th scope="col" className="border-b border-slate-300 px-3 py-2 font-bold">
                  Hour
                </th>
                <th scope="col" className="border-b border-slate-300 px-3 py-2 font-bold">
                  AQI
                </th>
                <th scope="col" className="border-b border-slate-300 px-3 py-2 font-bold">
                  PM2.5 (µg/m³)
                </th>
                <th scope="col" className="border-b border-slate-300 px-3 py-2 font-bold">
                  PM10 (µg/m³)
                </th>
                <th scope="col" className="border-b border-slate-300 px-3 py-2 font-bold">
                  Inversion Risk
                </th>
                <th scope="col" className="border-b border-slate-300 px-3 py-2 font-bold">
                  Wind / BLH
                </th>
                <th scope="col" className="border-b border-slate-300 px-3 py-2 font-bold">
                  Ventilation
                </th>
              </tr>
            </thead>
            <tbody>
              {points.map((point, idx) => {
                const invMeta = getInversionMeta(point.inversionRisk);
                return (
                  <tr
                    key={`row-${point.timestampIso}-${idx}`}
                    className="border-b border-slate-200 odd:bg-white even:bg-slate-50/60"
                  >
                    <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                      {point.hourLabel}
                    </td>
                    <td className="px-3 py-2 font-mono font-bold text-slate-900">
                      {point.aqi}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-900">
                      {formatNumber(point.pm25, 1)}
                    </td>
                    <td className="px-3 py-2 font-mono text-slate-900">
                      {formatNumber(point.pm10, 1)}
                    </td>
                    <td className="px-3 py-2 text-slate-900">{invMeta.label}</td>
                    <td className="px-3 py-2 font-mono text-slate-800">
                      {typeof point.windSpeedKmh === "number"
                        ? `${formatNumber(point.windSpeedKmh, 1)} km/h`
                        : "—"}
                      {typeof point.boundaryLayerHeightM === "number"
                        ? ` · ${Math.round(point.boundaryLayerHeightM)} m`
                        : ""}
                    </td>
                    <td className="px-3 py-2 font-semibold">
                      {point.ventilationWindowOpen ? (
                        <span className="text-emerald-900">Open Window</span>
                      ) : (
                        <span className="text-amber-900">Keep Sealed</span>
                      )}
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
