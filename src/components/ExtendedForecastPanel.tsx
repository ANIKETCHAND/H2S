"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  CloudLightning,
  CloudRain,
  Moon,
  Sun,
  Wind,
} from "lucide-react";
import type { AirQualityReport, DailyForecastPoint } from "@/types/contracts";
import {
  formatClockTime,
  formatDurationHoursMinutes,
  formatNumber,
  getAqiVisualMeta,
  getStandardLabel,
} from "@/utils";

interface ExtendedForecastPanelProps {
  report: AirQualityReport;
}

function buildWashoutNarrative(
  steps: NonNullable<AirQualityReport["minuteCast"]>,
): string {
  const totalMm = steps.reduce((sum, step) => sum + step.precipMm, 0);
  const wetSteps = steps.filter((step) => step.precipMm > 0.05).length;

  if (totalMm >= 0.5) {
    return `Active rain washout expected (${formatNumber(totalMm, 1)} mm across ${wetSteps} intervals over the next 2 hours) — wet deposition will help scrub coarse PM10 and surface haze.`;
  }
  if (wetSteps > 0) {
    return `Light precipitation traces expected (${formatNumber(totalMm, 1)} mm over the next 2 hours); minimal particulate washout impact.`;
  }
  return "Dry 2-hour atmospheric window ahead — zero rain washout of airborne PM2.5/PM10; rely on wind dispersion or indoor filtration.";
}

function formatShortDate(dateIso: string): string {
  const parsed = new Date(`${dateIso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return dateIso;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function DailyAqBadge({
  day,
  report,
}: {
  day: DailyForecastPoint;
  report: AirQualityReport;
}) {
  if (!day.aqAvailable || day.aqiPeak === undefined) {
    return (
      <span className="vg-badge inline-flex items-center rounded-full border border-slate-500 bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-900">
        AQ &gt;5d N/A
      </span>
    );
  }
  const meta = getAqiVisualMeta(
    day.aqiPeak,
    report.standard,
    day.aqiCategory ?? "Moderate",
  );
  return (
    <span
      className={`vg-badge inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClasses}`}
    >
      Peak AQI {day.aqiPeak} · {meta.label}
    </span>
  );
}

/**
 * Renders AccuWeather-grade extended meteorology & air quality outlooks:
 * Next-2h 15-min Precipitation Washout Cast, Today Daytime vs Tonight Split,
 * 4-Period Sub-Day Outlook, and Expandable 10-Day Forecast Accordion (with
 * explicit `AQ >5d N/A` transparency beyond the 5-day chemistry horizon).
 */
export function ExtendedForecastPanel({ report }: ExtendedForecastPanelProps) {
  const [expandedDayIso, setExpandedDayIso] = useState<string | null>(null);

  const minuteCast = report.minuteCast;
  const dayNight = report.dayNight;
  const subDayPeriods = report.subDayPeriods;
  const dailyForecast = report.dailyForecast;

  const hasAnySection =
    (minuteCast && minuteCast.length > 0) ||
    Boolean(dayNight) ||
    (subDayPeriods && subDayPeriods.length > 0) ||
    (dailyForecast && dailyForecast.length > 0);

  const dailyTempBounds = useMemo(() => {
    if (!dailyForecast || dailyForecast.length === 0) {
      return { min: 0, max: 35 };
    }
    const min = Math.min(...dailyForecast.map((d) => d.tempMinC));
    const max = Math.max(...dailyForecast.map((d) => d.tempMaxC));
    return { min, max: Math.max(max, min + 1) };
  }, [dailyForecast]);

  if (!hasAnySection) {
    return null;
  }

  return (
    <div
      id="extended-forecast-section"
      aria-labelledby="extended-forecast-heading"
      className="mt-5 space-y-4 border-t border-slate-200 pt-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-[#0B4F9C]" aria-hidden="true" />
          <h3
            id="extended-forecast-heading"
            className="text-sm font-extrabold uppercase tracking-wider text-slate-900 sm:text-base"
          >
            Multi-Horizon Weather &amp; Smog Forecast
          </h3>
        </div>
        <span className="vg-muted-text text-xs font-medium text-slate-700">
          2-Hour Washout · Day/Night · Sub-Day · 10-Day Outlook ({getStandardLabel(report.standard)})
        </span>
      </div>

      {/* 1. Next-2h Washout / MinuteCast */}
      {minuteCast && minuteCast.length > 0 && (
        <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/70 p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-900 sm:text-sm">
              <CloudRain className="h-4 w-4 text-[#0B4F9C]" aria-hidden="true" />
              Next-2h Washout &amp; Precipitation Cast
            </h4>
            <span className="vg-badge rounded-full border border-slate-400 bg-white px-2.5 py-0.5 text-xs font-bold text-slate-900">
              15-min intervals
            </span>
          </div>
          <p className="mb-3 text-xs font-medium text-slate-800 sm:text-sm">
            {buildWashoutNarrative(minuteCast)}
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
            {minuteCast.map((step, idx) => {
              const barHeightPct = Math.min(100, Math.max(8, Math.round((step.precipMm / 3) * 100)));
              const isWet = step.precipMm > 0.05;
              return (
                <div
                  key={`${step.timestampIso}-${idx}`}
                  className={`vg-subcard rounded-lg border p-2.5 ${
                    isWet ? "border-blue-700 bg-blue-50/70" : "border-slate-300 bg-white"
                  }`}
                >
                  <div className="font-mono text-xs font-extrabold text-slate-900">
                    {formatClockTime(step.timestampIso)}
                  </div>
                  <div
                    className="my-2 flex h-7 items-end rounded bg-slate-100 p-1"
                    aria-hidden="true"
                  >
                    <div
                      className="w-full rounded-xs"
                      style={{
                        height: `${isWet ? barHeightPct : 12}%`,
                        backgroundColor: isWet ? "#0B4F9C" : "#94A3B8",
                      }}
                    />
                  </div>
                  <div className="font-mono text-xs font-bold text-slate-900">
                    {formatNumber(step.precipMm, 1)} mm
                  </div>
                  <div className="vg-muted-text mt-0.5 text-[11px] font-medium text-slate-700">
                    {step.summary}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. Today Daytime vs Tonight Split */}
      {dayNight && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {[dayNight.daytime, dayNight.nighttime].map((half) => {
            const isDay = half.label === "Day";
            return (
              <div
                key={half.label}
                className="vg-subcard rounded-xl border border-slate-300 bg-white p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
                  <div className="flex items-center gap-2">
                    {isDay ? (
                      <Sun className="h-4 w-4 text-amber-700" aria-hidden="true" />
                    ) : (
                      <Moon className="h-4 w-4 text-[#0B4F9C]" aria-hidden="true" />
                    )}
                    <h4 className="text-sm font-extrabold text-slate-900">
                      {isDay ? "Today Daytime" : "Tonight"} · {half.conditionText}
                    </h4>
                  </div>
                  <div className="font-mono text-base font-black text-slate-900">
                    {isDay ? "Hi " : "Lo "}
                    {formatNumber(half.tempC, 1)}°C
                  </div>
                </div>

                <p className="mt-2.5 text-xs font-medium text-slate-800 sm:text-sm">
                  {half.narrative}
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div className="vg-subcard rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <span className="vg-muted-text block text-[11px] font-bold text-slate-700">
                      RealFeel
                    </span>
                    <span className="font-mono font-extrabold text-slate-900">
                      {formatNumber(half.realFeelC, 1)}°C
                    </span>
                    {isDay && typeof half.realFeelShadeC === "number" && (
                      <span className="vg-muted-text block text-[11px] text-slate-700">
                        Shade {formatNumber(half.realFeelShadeC, 1)}°C
                      </span>
                    )}
                  </div>

                  <div className="vg-subcard rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <span className="vg-muted-text block text-[11px] font-bold text-slate-700">
                      Precip / Storm
                    </span>
                    <span className="font-mono font-extrabold text-slate-900">
                      {Math.round(half.precipProbPct)}% ({formatNumber(half.precipMm, 1)} mm)
                    </span>
                    <span className="vg-muted-text block text-[11px] text-slate-700">
                      Storm {Math.round(half.thunderstormProbPct)}%
                    </span>
                  </div>

                  <div className="vg-subcard rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <span className="vg-muted-text block text-[11px] font-bold text-slate-700">
                      Wind / Gusts
                    </span>
                    <span className="font-mono font-extrabold text-slate-900">
                      {formatNumber(half.windSpeedKmh, 1)} {half.windCompass}
                    </span>
                    <span className="vg-muted-text block text-[11px] text-slate-700">
                      Gusts {formatNumber(half.windGustsKmh, 1)} km/h
                    </span>
                  </div>

                  <div className="vg-subcard rounded-lg border border-slate-200 bg-slate-50 p-2">
                    <span className="vg-muted-text block text-[11px] font-bold text-slate-700">
                      {isDay ? "UV / Solar" : "Cloud Cover"}
                    </span>
                    <span className="font-mono font-extrabold text-slate-900">
                      {isDay
                        ? `UV ${formatNumber(half.uvIndexMax, 1)} · ${formatNumber(half.solarBrightnessIndex, 1)}/10`
                        : `${Math.round(half.cloudCoverPct)}%`}
                    </span>
                    <span className="vg-muted-text block text-[11px] text-slate-700">
                      {isDay
                        ? `Clouds ${Math.round(half.cloudCoverPct)}%`
                        : `Range ${formatNumber(half.tempMinC, 1)}–${formatNumber(half.tempMaxC, 1)}°C`}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 3. 4-Period Sub-Day Outlook */}
      {subDayPeriods && subDayPeriods.length > 0 && (
        <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/70 p-4">
          <h4 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-900 sm:text-sm">
            4-Period Sub-Day Breakdown
          </h4>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {subDayPeriods.map((period) => {
              const aqMeta = getAqiVisualMeta(
                period.aqi,
                report.standard,
                `AQI ${period.aqi}`,
              );
              return (
                <div
                  key={period.period}
                  className="vg-subcard rounded-xl border border-slate-300 bg-white p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">
                        {period.label}
                      </div>
                      <div className="vg-muted-text font-mono text-[11px] font-semibold text-slate-700">
                        {period.timeRangeLabel}
                      </div>
                    </div>
                    <span
                      className={`vg-badge rounded-full border px-2 py-0.5 font-mono text-[11px] font-bold ${aqMeta.badgeClasses}`}
                    >
                      AQI {period.aqi}
                    </span>
                  </div>

                  <div className="mt-2 flex items-baseline justify-between gap-2">
                    <span className="font-mono text-xl font-black text-slate-900">
                      {formatNumber(period.tempC, 1)}°C
                    </span>
                    <span className="vg-muted-text text-xs font-semibold text-slate-700">
                      RealFeel {formatNumber(period.feelsLikeC, 1)}°C
                    </span>
                  </div>

                  <div className="mt-1 text-xs font-semibold text-slate-800">
                    {period.conditionText}
                  </div>

                  <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-slate-200 pt-2 text-[11px]">
                    <div className="flex items-center gap-1 font-medium text-slate-800">
                      <CloudRain className="h-3 w-3 text-[#0B4F9C]" aria-hidden="true" />
                      Precip {Math.round(period.precipProbPct)}%
                    </div>
                    <div className="flex items-center gap-1 font-medium text-slate-800">
                      <CloudLightning className="h-3 w-3 text-amber-700" aria-hidden="true" />
                      Storm {Math.round(period.thunderstormProbPct)}%
                    </div>
                    <div className="flex items-center gap-1 font-medium text-slate-800">
                      <Wind className="h-3 w-3 text-[#0B4F9C]" aria-hidden="true" />
                      {formatNumber(period.windKmh, 0)} / {formatNumber(period.gustKmh, 0)} km/h
                    </div>
                    <div className="font-mono font-bold text-slate-900">
                      PM2.5 {formatNumber(period.pm25, 1)} µg/m³
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. 10-Day Forecast Accordion */}
      {dailyForecast && dailyForecast.length > 0 && (
        <div className="vg-subcard rounded-xl border border-slate-300 bg-white p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 sm:text-sm">
              10-Day Weather &amp; 5-Day Air Quality Outlook
            </h4>
            <span className="vg-muted-text text-xs font-medium text-slate-700">
              Select a day to expand RealFeel, gusts, UV, daylight &amp; peak AQ
            </span>
          </div>

          <div className="divide-y divide-slate-200 rounded-xl border border-slate-300">
            {dailyForecast.map((day) => {
              const isExpanded = expandedDayIso === day.dateIso;
              const panelId = `daily-panel-${day.dateIso}`;
              const span = dailyTempBounds.max - dailyTempBounds.min;
              const leftPct = Math.round(((day.tempMinC - dailyTempBounds.min) / span) * 100);
              const widthPct = Math.max(
                10,
                Math.round(((day.tempMaxC - day.tempMinC) / span) * 100),
              );

              return (
                <div key={day.dateIso} className="bg-white">
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={panelId}
                    onClick={() =>
                      setExpandedDayIso((prev) =>
                        prev === day.dateIso ? null : day.dateIso,
                      )
                    }
                    className="flex w-full flex-wrap items-center justify-between gap-3 px-3 py-3 text-left transition hover:bg-slate-50 sm:px-4"
                  >
                    <div className="flex min-w-[130px] items-baseline gap-2">
                      <span className="text-sm font-extrabold text-slate-900">
                        {day.dayLabel}
                      </span>
                      <span className="vg-muted-text font-mono text-xs font-medium text-slate-700">
                        {formatShortDate(day.dateIso)}
                      </span>
                    </div>

                    <div className="min-w-[140px] flex-1 text-xs font-semibold text-slate-800 sm:text-sm">
                      {day.condition}
                    </div>

                    <div className="flex items-center gap-2 font-mono text-xs font-bold text-slate-800">
                      <CloudRain className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
                      <span>{Math.round(day.precipProbPct)}%</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-700">
                        {Math.round(day.tempMinC)}°
                      </span>
                      <div
                        className="hidden h-2 w-20 overflow-hidden rounded-full bg-slate-200 sm:block"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full bg-[#0B4F9C]"
                          style={{
                            marginLeft: `${Math.max(0, Math.min(88, leftPct))}%`,
                            width: `${Math.min(100 - Math.max(0, leftPct), widthPct)}%`,
                          }}
                        />
                      </div>
                      <span className="font-mono text-sm font-extrabold text-slate-900">
                        {Math.round(day.tempMaxC)}°C
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <DailyAqBadge day={day} report={report} />
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4 text-slate-800" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4 text-slate-800" aria-hidden="true" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div
                      id={panelId}
                      className="border-t border-slate-200 bg-slate-50/80 px-3 py-3 sm:px-4"
                    >
                      <div className="grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3 lg:grid-cols-6">
                        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
                          <span className="vg-muted-text block text-[11px] font-bold text-slate-700">
                            RealFeel Hi / Lo
                          </span>
                          <span className="mt-0.5 block font-mono font-extrabold text-slate-900">
                            {formatNumber(day.realFeelMaxC, 1)}° /{" "}
                            {formatNumber(day.realFeelMinC, 1)}°C
                          </span>
                        </div>

                        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
                          <span className="vg-muted-text block text-[11px] font-bold text-slate-700">
                            Precip Volume
                          </span>
                          <span className="mt-0.5 block font-mono font-extrabold text-slate-900">
                            {Math.round(day.precipProbPct)}% · {formatNumber(day.precipMm, 1)} mm
                          </span>
                        </div>

                        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
                          <span className="vg-muted-text block text-[11px] font-bold text-slate-700">
                            Wind / Gusts
                          </span>
                          <span className="mt-0.5 block font-mono font-extrabold text-slate-900">
                            {formatNumber(day.windMaxKmh, 1)} / {formatNumber(day.gustMaxKmh, 1)}{" "}
                            km/h {day.windCompass ?? ""}
                          </span>
                        </div>

                        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
                          <span className="vg-muted-text block text-[11px] font-bold text-slate-700">
                            UV Max
                          </span>
                          <span className="mt-0.5 block font-mono font-extrabold text-slate-900">
                            {formatNumber(day.uvMax, 1)}
                          </span>
                        </div>

                        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
                          <span className="vg-muted-text block text-[11px] font-bold text-slate-700">
                            Daylight
                          </span>
                          <span className="mt-0.5 block font-mono font-extrabold text-slate-900">
                            {formatDurationHoursMinutes(day.daylightDurationSec)}
                          </span>
                        </div>

                        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
                          <span className="vg-muted-text block text-[11px] font-bold text-slate-700">
                            Air Quality Window
                          </span>
                          <span className="mt-0.5 block font-mono font-extrabold text-slate-900">
                            {day.aqAvailable && day.aqiPeak !== undefined
                              ? `AQI ${day.aqiPeak} (${formatNumber(day.pm25Peak ?? 0, 1)} µg/m³)`
                              : "AQ >5d N/A"}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
