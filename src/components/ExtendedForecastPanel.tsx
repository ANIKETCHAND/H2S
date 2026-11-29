"use client";

import React, { useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Moon,
  Sun,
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
  highContrast?: boolean;
}

function buildWashoutSummary(
  steps: NonNullable<AirQualityReport["minuteCast"]>,
): string {
  const totalMm = steps.reduce((sum, step) => sum + step.precipMm, 0);
  const wetSteps = steps.filter((step) => step.precipMm > 0.05).length;

  if (totalMm >= 0.5) {
    return `Rain washout (${formatNumber(totalMm, 1)} mm across ${wetSteps} slots) helps scrub coarse haze.`;
  }
  if (wetSteps > 0) {
    return `Light rain traces (${formatNumber(totalMm, 1)} mm) — minimal particulate washout.`;
  }
  return "Dry 2h window — zero rain washout; rely on wind dispersion or indoor filtration.";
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
      <span className="vg-badge atmos-hc-solid atmos-ink inline-flex items-center rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-[11px] font-bold">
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
 * Renders multi-horizon weather & smog forecasts in One UI frosted-glass cards:
 * 2-hour 15-min precipitation washout strip, Today Daytime vs Tonight split,
 * 4-period sub-day outlook, and expandable 10-day forecast accordion.
 */
export function ExtendedForecastPanel({
  report,
  highContrast = false,
}: ExtendedForecastPanelProps) {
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

  const coolIconTone = highContrast ? "text-black" : "text-sky-200";
  const warmIconTone = highContrast ? "text-black" : "text-amber-300";

  return (
    <div
      id="extended-forecast-section"
      aria-labelledby="extended-forecast-heading"
      className="atmos-card space-y-5 p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <CalendarDays className={`h-4 w-4 ${coolIconTone}`} aria-hidden="true" />
          <h3
            id="extended-forecast-heading"
            className="atmos-ink text-sm font-extrabold uppercase tracking-wider sm:text-base"
          >
            Multi-Horizon Weather &amp; Smog Forecast
          </h3>
        </div>
        <span className="vg-muted-text atmos-muted text-xs font-semibold">
          {getStandardLabel(report.standard)}
        </span>
      </div>

      {/* 1. Next-2h Washout / MinuteCast compact sparkline strip */}
      {minuteCast && minuteCast.length > 0 && (
        <div className="atmos-card-soft p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="atmos-ink flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider sm:text-sm">
              <CloudRain className={`h-4 w-4 ${coolIconTone}`} aria-hidden="true" />
              Next-2h Washout &amp; Precipitation Cast
            </h4>
            <span className="vg-badge atmos-hc-solid atmos-ink rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-xs font-bold">
              15-min intervals
            </span>
          </div>
          <p className="vg-muted-text atmos-muted mt-1 text-xs font-medium">
            {buildWashoutSummary(minuteCast)}
          </p>

          <div className="mt-3 grid grid-cols-2 gap-2 min-[420px]:grid-cols-4 sm:grid-cols-8">
            {minuteCast.map((step, idx) => {
              const barHeightPct = Math.min(
                100,
                Math.max(14, Math.round((step.precipMm / 3) * 100)),
              );
              const isWet = step.precipMm > 0.05;
              return (
                <div
                  key={`${step.timestampIso}-${idx}`}
                  className={`atmos-card-soft flex flex-col items-center px-2 py-2.5 text-center ${
                    isWet && !highContrast ? "bg-sky-400/20" : ""
                  }`}
                >
                  <span className="atmos-ink font-mono text-[11px] font-bold">
                    {formatClockTime(step.timestampIso)}
                  </span>
                  <div
                    className={`my-1.5 flex h-5 w-full max-w-[36px] items-end justify-center rounded-sm p-0.5 ${
                      highContrast ? "bg-slate-200" : "bg-white/15"
                    }`}
                    aria-hidden="true"
                  >
                    <div
                      className="w-full rounded-xs"
                      style={{
                        height: `${isWet ? barHeightPct : 16}%`,
                        backgroundColor: isWet
                          ? highContrast
                            ? "#000000"
                            : "#7DD3FC"
                          : highContrast
                            ? "#64748B"
                            : "rgba(255,255,255,0.45)",
                      }}
                    />
                  </div>
                  <span className="atmos-ink font-mono text-[11px] font-extrabold">
                    {formatNumber(step.precipMm, 1)} mm
                  </span>
                  <span className="vg-muted-text atmos-muted max-w-full truncate text-[10px] font-medium">
                    {step.summary}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. Today Daytime vs Tonight Split */}
      {dayNight && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[dayNight.daytime, dayNight.nighttime].map((half) => {
            const isDay = half.label === "Day";
            return (
              <div key={half.label} className="atmos-card-soft p-4 sm:p-5">
                <div className="atmos-divider flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                  <div className="flex items-center gap-2">
                    {isDay ? (
                      <Sun className={`h-4 w-4 ${warmIconTone}`} aria-hidden="true" />
                    ) : (
                      <Moon className={`h-4 w-4 ${coolIconTone}`} aria-hidden="true" />
                    )}
                    <h4 className="atmos-ink text-sm font-extrabold">
                      {isDay ? "Today Daytime" : "Tonight"} · {half.conditionText}
                    </h4>
                  </div>
                  <div className="atmos-display-num atmos-ink text-xl font-bold">
                    {isDay ? "Hi " : "Lo "}
                    {formatNumber(half.tempC, 1)}°C
                  </div>
                </div>

                <p className="atmos-muted mt-3 text-xs font-medium leading-relaxed sm:text-sm">
                  {half.narrative}
                </p>

                <div className="atmos-divider mt-3 grid grid-cols-2 gap-x-5 gap-y-2 border-t pt-3 text-xs">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="vg-muted-text atmos-muted font-semibold">
                      RealFeel
                    </span>
                    <span className="atmos-ink font-mono font-bold">
                      {formatNumber(half.realFeelC, 1)}°C
                      {isDay && typeof half.realFeelShadeC === "number"
                        ? ` (${formatNumber(half.realFeelShadeC, 0)}° shade)`
                        : ""}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    <span className="vg-muted-text atmos-muted font-semibold">
                      Precip
                    </span>
                    <span className="atmos-ink font-mono font-bold">
                      {Math.round(half.precipProbPct)}% · {formatNumber(half.precipMm, 1)} mm
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    <span className="vg-muted-text atmos-muted font-semibold">
                      Wind
                    </span>
                    <span className="atmos-ink font-mono font-bold">
                      {formatNumber(half.windSpeedKmh, 0)} {half.windCompass} · G{" "}
                      {formatNumber(half.windGustsKmh, 0)}
                    </span>
                  </div>

                  <div className="flex items-baseline justify-between gap-2">
                    <span className="vg-muted-text atmos-muted font-semibold">
                      {isDay ? "UV / Clouds" : "Clouds / Range"}
                    </span>
                    <span className="atmos-ink font-mono font-bold">
                      {isDay
                        ? `UV ${formatNumber(half.uvIndexMax, 1)} · ${Math.round(half.cloudCoverPct)}%`
                        : `${Math.round(half.cloudCoverPct)}% · ${formatNumber(half.tempMinC, 0)}–${formatNumber(half.tempMaxC, 0)}°`}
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
        <div className="atmos-card-soft p-4 sm:p-5">
          <h4 className="atmos-ink mb-3.5 text-xs font-extrabold uppercase tracking-wider sm:text-sm">
            4-Period Sub-Day Breakdown
          </h4>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {subDayPeriods.map((period) => {
              const aqMeta = getAqiVisualMeta(
                period.aqi,
                report.standard,
                `AQI ${period.aqi}`,
              );
              return (
                <div
                  key={period.period}
                  className="atmos-card-soft flex flex-col justify-between p-3.5"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="atmos-ink text-sm font-extrabold">
                          {period.label}
                        </div>
                        <div className="vg-muted-text atmos-muted font-mono text-[11px] font-medium">
                          {period.timeRangeLabel}
                        </div>
                      </div>
                      <span
                        className={`vg-badge rounded-full border px-2 py-0.5 font-mono text-[11px] font-bold ${aqMeta.badgeClasses}`}
                      >
                        AQI {period.aqi}
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-baseline justify-between gap-2">
                      <span className="atmos-display-num atmos-ink text-2xl font-bold">
                        {formatNumber(period.tempC, 1)}°C
                      </span>
                      <span className="vg-muted-text atmos-muted text-xs font-medium">
                        RealFeel {formatNumber(period.feelsLikeC, 1)}°C
                      </span>
                    </div>

                    <div className="atmos-ink mt-1 text-xs font-semibold">
                      {period.conditionText}
                    </div>
                  </div>

                  <div className="vg-muted-text atmos-muted atmos-divider mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-2.5 font-mono text-[11px]">
                    <span>Precip {Math.round(period.precipProbPct)}%</span>
                    <span>
                      Wind {formatNumber(period.windKmh, 0)}/{formatNumber(period.gustKmh, 0)} km/h
                    </span>
                    <span className="atmos-ink font-bold">
                      PM2.5 {formatNumber(period.pm25, 1)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. 10-Day Weather & 5-Day Air Quality Outlook Accordion */}
      {dailyForecast && dailyForecast.length > 0 && (
        <div className="atmos-card-soft p-4 sm:p-5">
          <h4 className="atmos-ink mb-3.5 text-xs font-extrabold uppercase tracking-wider sm:text-sm">
            10-Day Weather &amp; 5-Day Air Quality Outlook
          </h4>

          <div className="space-y-2">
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
                <div
                  key={day.dateIso}
                  className="atmos-card-soft overflow-hidden"
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    aria-controls={panelId}
                    onClick={() =>
                      setExpandedDayIso((prev) =>
                        prev === day.dateIso ? null : day.dateIso,
                      )
                    }
                    className="atmos-ink flex w-full flex-wrap items-center justify-between gap-3 bg-transparent px-3.5 py-3 text-left transition hover:bg-white/10 sm:px-4"
                  >
                    <div className="flex min-w-[130px] items-baseline gap-2">
                      <span className="atmos-ink text-sm font-extrabold">
                        {day.dayLabel}
                      </span>
                      <span className="vg-muted-text atmos-muted font-mono text-xs font-medium">
                        {formatShortDate(day.dateIso)}
                      </span>
                    </div>

                    <div className="atmos-muted min-w-[140px] flex-1 text-xs font-semibold sm:text-sm">
                      {day.condition}
                    </div>

                    <div className="atmos-ink flex items-center gap-1.5 font-mono text-xs font-bold">
                      <CloudRain className={`h-3.5 w-3.5 ${coolIconTone}`} aria-hidden="true" />
                      <span>{Math.round(day.precipProbPct)}%</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="atmos-muted font-mono text-xs font-semibold">
                        {Math.round(day.tempMinC)}°
                      </span>
                      <div
                        className={`hidden h-1.5 w-24 overflow-hidden rounded-full sm:block ${
                          highContrast ? "bg-slate-200" : "bg-white/20"
                        }`}
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full"
                          style={{
                            marginLeft: `${Math.max(0, Math.min(88, leftPct))}%`,
                            width: `${Math.min(100 - Math.max(0, leftPct), widthPct)}%`,
                            background: highContrast
                              ? "#000000"
                              : "linear-gradient(90deg, #38BDF8 0%, #FBBF24 55%, #FB923C 100%)",
                          }}
                        />
                      </div>
                      <span className="atmos-ink font-mono text-sm font-extrabold">
                        {Math.round(day.tempMaxC)}°C
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <DailyAqBadge day={day} report={report} />
                      {isExpanded ? (
                        <ChevronUp className="atmos-ink h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="atmos-ink h-4 w-4" aria-hidden="true" />
                      )}
                    </div>
                  </button>

                  {isExpanded && (
                    <div
                      id={panelId}
                      className="atmos-divider border-t bg-white/[0.04] px-3.5 py-3 sm:px-4"
                    >
                      <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs sm:grid-cols-3 lg:grid-cols-6">
                        <div>
                          <span className="vg-muted-text atmos-muted block text-[11px] font-semibold">
                            RealFeel Hi / Lo
                          </span>
                          <span className="atmos-ink mt-0.5 block font-mono font-bold">
                            {formatNumber(day.realFeelMaxC, 1)}° /{" "}
                            {formatNumber(day.realFeelMinC, 1)}°C
                          </span>
                        </div>

                        <div>
                          <span className="vg-muted-text atmos-muted block text-[11px] font-semibold">
                            Precip Volume
                          </span>
                          <span className="atmos-ink mt-0.5 block font-mono font-bold">
                            {Math.round(day.precipProbPct)}% · {formatNumber(day.precipMm, 1)} mm
                          </span>
                        </div>

                        <div>
                          <span className="vg-muted-text atmos-muted block text-[11px] font-semibold">
                            Wind / Gusts
                          </span>
                          <span className="atmos-ink mt-0.5 block font-mono font-bold">
                            {formatNumber(day.windMaxKmh, 1)} / {formatNumber(day.gustMaxKmh, 1)}{" "}
                            km/h {day.windCompass ?? ""}
                          </span>
                        </div>

                        <div>
                          <span className="vg-muted-text atmos-muted block text-[11px] font-semibold">
                            UV Max
                          </span>
                          <span className="atmos-ink mt-0.5 block font-mono font-bold">
                            {formatNumber(day.uvMax, 1)}
                          </span>
                        </div>

                        <div>
                          <span className="vg-muted-text atmos-muted block text-[11px] font-semibold">
                            Daylight
                          </span>
                          <span className="atmos-ink mt-0.5 block font-mono font-bold">
                            {formatDurationHoursMinutes(day.daylightDurationSec)}
                          </span>
                        </div>

                        <div>
                          <span className="vg-muted-text atmos-muted block text-[11px] font-semibold">
                            Air Quality Window
                          </span>
                          <span className="atmos-ink mt-0.5 block font-mono font-bold">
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
