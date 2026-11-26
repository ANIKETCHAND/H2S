"use client";

import React, { useId, useMemo, useState } from "react";
import { Shield, Table2, Wind } from "lucide-react";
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

export function VentilationChart({
  hourlyForecast,
  standard,
  bestVentilationWindow,
}: VentilationChartProps) {
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [showTable, setShowTable] = useState<boolean>(false);
  const scrubberId = useId();

  const points = useMemo(() => hourlyForecast.slice(0, 24), [hourlyForecast]);

  const chartMetrics = useMemo(() => {
    const width = 760;
    const height = 220;
    const padLeft = 46;
    const padRight = 20;
    const padTop = 22;
    const padBottom = 38;
    const plotWidth = width - padLeft - padRight;
    const plotHeight = height - padTop - padBottom;

    const maxPm25 = Math.max(
      35,
      ...points.map((p) => p.pm25),
      WHO_PM25_24H_GUIDELINE * 1.4,
    );
    const yMax = Math.ceil(maxPm25 / 10) * 10;

    const coords = points.map((point, index) => {
      const ratioX = points.length > 1 ? index / (points.length - 1) : 0;
      const x = padLeft + ratioX * plotWidth;
      const y = padTop + plotHeight - (point.pm25 / yMax) * plotHeight;
      return { point, index, x, y };
    });

    const linePath = coords
      .map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" ");

    const areaPath =
      coords.length > 0
        ? `${linePath} L${coords[coords.length - 1]?.x.toFixed(1) ?? padLeft},${(
            padTop + plotHeight
          ).toFixed(1)} L${coords[0]?.x.toFixed(1) ?? padLeft},${(
            padTop + plotHeight
          ).toFixed(1)} Z`
        : "";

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
      whoY,
      coords,
      linePath,
      areaPath,
    };
  }, [points]);

  if (points.length === 0) {
    return (
      <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50 p-4 text-sm text-slate-700">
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
    <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900 sm:text-base">
            <Wind className="h-4 w-4 text-[#0B4F9C]" aria-hidden="true" />
            24-Hour Clean-Air Ventilation Window Chart
          </h3>
          <p className="vg-muted-text text-xs text-slate-700">
            Green vertical bands mark safer ventilation hours ({bestVentilationWindow}).
            Dashed line shows WHO 24h PM2.5 guideline (15 µg/m³).
          </p>
        </div>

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
              {typeof activePoint.humidityPct === "number" && (
                <span className="vg-muted-text text-slate-700">
                  RH: {Math.round(activePoint.humidityPct)}%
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
          aria-label={`24-hour PM2.5 and clean-air ventilation window chart. Best window: ${bestVentilationWindow}.`}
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
            const labelVal = Math.round(fraction * chartMetrics.yMax);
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
                  {labelVal}
                </text>
              </g>
            );
          })}

          {/* Green shaded bands for clean-air ventilation windows */}
          {chartMetrics.coords.map((coord, idx) => {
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
          <path d={chartMetrics.areaPath} fill="url(#vgPmAreaGrad)" />
          <path
            d={chartMetrics.linePath}
            fill="none"
            stroke="#0B4F9C"
            strokeWidth="2.75"
            strokeLinejoin="round"
            strokeLinecap="round"
          />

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
                  cy={coord.y}
                  r={isSelected ? 6.5 : 4}
                  fill={coord.point.ventilationWindowOpen ? "#047857" : "#0B4F9C"}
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
