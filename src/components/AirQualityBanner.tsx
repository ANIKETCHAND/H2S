"use client";

import React, { useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Info,
  Layers,
  MapPin,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { AirQualityReport } from "@/types/contracts";
import {
  POLLUTANT_META,
  WHO_PM25_24H_GUIDELINE,
  buildPollutantReadings,
  formatNumber,
  formatObservedTime,
  getAqiScaleBands,
  getAqiVisualMeta,
  getInversionMeta,
  getSourceLabel,
  getStandardLabel,
} from "@/utils";
import { AstronomyAndHealthPanel } from "@/components/AstronomyAndHealthPanel";
import { ExtendedForecastPanel } from "@/components/ExtendedForecastPanel";
import { VentilationChart } from "@/components/VentilationChart";
import { WeatherTelemetryCard } from "@/components/WeatherTelemetryCard";

interface AirQualityBannerProps {
  report: AirQualityReport | null;
  isLoading: boolean;
  seniorMode: boolean;
}

function SeverityIcon({
  severity,
  className,
}: {
  severity: ReturnType<typeof getAqiVisualMeta>["severityLevel"];
  className?: string;
}) {
  switch (severity) {
    case "good":
      return <ShieldCheck className={className} aria-hidden="true" />;
    case "moderate":
      return <Info className={className} aria-hidden="true" />;
    case "usg":
      return <AlertTriangle className={className} aria-hidden="true" />;
    case "unhealthy":
      return <ShieldAlert className={className} aria-hidden="true" />;
    case "very_unhealthy":
      return <AlertOctagon className={className} aria-hidden="true" />;
    case "hazardous":
      return <Flame className={className} aria-hidden="true" />;
  }
}

export function AirQualityBanner({
  report,
  isLoading,
  seniorMode,
}: AirQualityBannerProps) {
  const [aqTab, setAqTab] = useState<"pollutants" | "scale">("pollutants");
  const [expandedPollutant, setExpandedPollutant] = useState<string | null>("pm25");

  if (!report && isLoading) {
    return (
      <section
        id="aq-banner-section"
        aria-labelledby="aq-banner-heading"
        className="vg-card rounded-2xl border border-slate-300 bg-white p-6 shadow-xs"
      >
        <h2 id="aq-banner-heading" className="text-lg font-bold text-slate-900">
          Live Smog &amp; Winter Inversion Command
        </h2>
        <p className="mt-2 text-sm text-slate-700" aria-live="polite">
          Loading live atmospheric telemetry, weather conditions, pollutant readings, and
          boundary-layer forecast...
        </p>
      </section>
    );
  }

  if (!report) {
    return null;
  }

  const aqiMeta = getAqiVisualMeta(report.aqi, report.standard, report.category);
  const inversionMeta = getInversionMeta(report.inversionRisk);
  const sourceMeta = getSourceLabel(report.source);
  const whoMultiplier = report.pollutants.pm25 / WHO_PM25_24H_GUIDELINE;
  const peerStandardLabel =
    report.standard === "US_EPA" ? "India CPCB NAQI" : "US EPA 2024";
  const peerAqiValue =
    report.standard === "US_EPA" ? report.indiaCpcbAqi : report.usEpaAqi;

  const scaleBands = getAqiScaleBands(report.standard);
  const pollutantReadings = buildPollutantReadings(
    report.pollutants,
    report.standard,
    report.dominantPollutant,
  );

  // 3-ring concentric gauge progress math
  const maxScale = report.standard === "INDIA_CPCB" ? 500 : 350;
  const gaugeProgress = Math.min(1, Math.max(0.06, report.aqi / maxScale));
  const outerR = 54;
  const midR = 42;
  const innerR = 30;
  const outerCirc = 2 * Math.PI * outerR;
  const midCirc = 2 * Math.PI * midR;
  const innerCirc = 2 * Math.PI * innerR;

  return (
    <section
      id="aq-banner-section"
      aria-labelledby="aq-banner-heading"
      className={`vg-card rounded-2xl border border-slate-300 border-l-8 ${aqiMeta.borderClasses} bg-white p-5 shadow-xs sm:p-6`}
    >
      {/* Top Location & Source Metadata Row */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="aq-banner-heading"
              className="flex items-center gap-2 text-xl font-extrabold text-slate-900 sm:text-2xl"
            >
              <MapPin className="h-5 w-5 text-[#0B4F9C]" aria-hidden="true" />
              {report.city}, {report.country}
            </h2>
            <span
              className={`vg-badge inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${sourceMeta.classes}`}
            >
              {sourceMeta.label}
            </span>
          </div>
          <p className="vg-muted-text mt-1 text-xs font-medium text-slate-700 sm:text-sm">
            Coordinates:{" "}
            <span className="font-mono">
              {report.lat.toFixed(2)}, {report.lon.toFixed(2)}
            </span>{" "}
            · Observed: {formatObservedTime(report.observedAtIso)}
            {isLoading ? " · Updating..." : ""}
          </p>
        </div>

        {/* AccuWeather-style 3-Ring Concentric Dotted Circular AQI Gauge + Severity Bar */}
        <div className="flex flex-wrap items-center gap-4">
          <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
            <svg
              viewBox="0 0 132 132"
              aria-hidden="true"
              className="h-32 w-32 -rotate-90"
            >
              {/* Outer dotted track + active arc */}
              <circle
                cx="66"
                cy="66"
                r={outerR}
                fill="none"
                stroke="#CBD5E1"
                strokeWidth="4.5"
                strokeDasharray="2 5"
              />
              <circle
                cx="66"
                cy="66"
                r={outerR}
                fill="none"
                stroke={aqiMeta.accentHex}
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeDasharray={`${(outerCirc * gaugeProgress).toFixed(1)} ${outerCirc.toFixed(1)}`}
              />
              {/* Middle dotted ring */}
              <circle
                cx="66"
                cy="66"
                r={midR}
                fill="none"
                stroke="#94A3B8"
                strokeWidth="2.5"
                strokeDasharray="2 6"
              />
              <circle
                cx="66"
                cy="66"
                r={midR}
                fill="none"
                stroke={aqiMeta.accentHex}
                strokeOpacity="0.65"
                strokeWidth="2.5"
                strokeDasharray={`${(midCirc * Math.min(1, gaugeProgress * 0.92)).toFixed(1)} ${midCirc.toFixed(1)}`}
              />
              {/* Inner concentric dotted ring */}
              <circle
                cx="66"
                cy="66"
                r={innerR}
                fill="none"
                stroke="#CBD5E1"
                strokeWidth="2"
                strokeDasharray="1.5 4.5"
              />
              <circle
                cx="66"
                cy="66"
                r={innerR}
                fill="none"
                stroke={aqiMeta.accentHex}
                strokeOpacity="0.45"
                strokeWidth="2"
                strokeDasharray={`${(innerCirc * Math.min(1, gaugeProgress * 0.85)).toFixed(1)} ${innerCirc.toFixed(1)}`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-3xl font-black tracking-tight text-slate-900">
                {report.aqi}
              </span>
              <span className="vg-muted-text text-[10px] font-extrabold uppercase tracking-wider text-slate-700">
                AQI
              </span>
            </div>
          </div>

          {/* Paired AQI Badge, 6-Tier Severity Bar & Peer Standard Readout */}
          <div className="max-w-sm space-y-2">
            <div
              className={`vg-badge inline-flex items-center gap-2.5 rounded-xl border-2 px-3.5 py-2 ${aqiMeta.badgeClasses}`}
            >
              <SeverityIcon severity={aqiMeta.severityLevel} className="h-6 w-6 shrink-0" />
              <div>
                <div className="text-sm font-extrabold uppercase tracking-wide">
                  {aqiMeta.label}
                </div>
                <div className="text-xs font-bold">
                  {aqiMeta.standardLabel} · {peerStandardLabel}: {peerAqiValue}
                </div>
              </div>
            </div>

            {/* 6-tier severity progress bar */}
            <div className="space-y-1">
              <div className="grid grid-cols-6 gap-1" aria-hidden="true">
                {scaleBands.map((band) => {
                  const isActive =
                    report.aqi >= band.minAqi && report.aqi <= band.maxAqi;
                  return (
                    <div
                      key={band.rangeLabel}
                      className={`h-2 rounded-full transition ${
                        isActive ? "ring-2 ring-slate-900 ring-offset-1" : "opacity-55"
                      }`}
                      style={{ backgroundColor: band.accentHex }}
                    />
                  );
                })}
              </div>
              <p className="sr-only">
                Current air quality is {report.aqi} ({aqiMeta.label}) under{" "}
                {aqiMeta.standardLabel}.
              </p>
              <p className="vg-muted-text text-xs font-medium text-slate-700">
                {report.healthAdvisory}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Simple Senior Mode Plain-Language Callout */}
      {seniorMode && (
        <div className="mt-4 rounded-xl border-2 border-[#0B4F9C] bg-blue-50 p-4 text-slate-900">
          <p className="text-base font-extrabold">
            Plain-Language Summary for Today:
          </p>
          <p className="mt-1 text-base font-medium">
            Air quality in {report.city} is <strong>{report.category}</strong> (AQI{" "}
            {report.aqi}), {formatNumber(report.weather.temperatureC, 1)}°C (
            {report.weather.conditionText}). Fine dust (PM2.5) is{" "}
            <strong>{formatNumber(whoMultiplier, 1)} times</strong> the World Health
            Organization daily safe limit.{" "}
            <strong>Best time to open windows: {report.bestVentilationWindow}.</strong>{" "}
            {report.healthAdvisory}
          </p>
        </div>
      )}

      {/* Command Metrics Row: WHO Exceedance, Inversion Risk, Best Ventilation Window */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* WHO 2021 Exceedance */}
        <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/80 p-4">
          <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
            WHO 2021 Guideline Exceedance
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="font-mono text-2xl font-extrabold text-slate-900">
              {formatNumber(whoMultiplier, 1)}x
            </span>
            <span className="text-sm font-semibold text-slate-800">
              WHO 24h PM2.5 limit (15 µg/m³)
            </span>
          </div>
          <p className="vg-muted-text mt-1.5 text-xs text-slate-700">
            Dominant pollutant:{" "}
            <strong className="text-slate-900">
              {POLLUTANT_META[report.dominantPollutant].name}
            </strong>{" "}
            ({getStandardLabel(report.standard)})
          </p>
        </div>

        {/* Inversion Trap Risk */}
        <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/80 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Winter Inversion Trap Risk
            </span>
            <span
              className={`vg-badge inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${inversionMeta.classes}`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              {inversionMeta.label}
            </span>
          </div>
          <p className="mt-2 text-sm font-medium text-slate-900">
            {report.inversionReason}
          </p>
        </div>

        {/* Best Ventilation Window & Health Advisory */}
        <div className="vg-subcard rounded-xl border border-emerald-700/60 bg-emerald-50/60 p-4">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-900">
            <Clock className="h-4 w-4" aria-hidden="true" />
            Best Ventilation Window
          </div>
          <p className="mt-1.5 font-mono text-base font-extrabold text-emerald-950">
            {report.bestVentilationWindow}
          </p>
          <p className="mt-1.5 text-xs font-medium text-slate-900 sm:text-sm">
            {report.healthAdvisory}
          </p>
        </div>
      </div>

      {/* Live Weather & Extended AccuWeather Conditions Strip */}
      <WeatherTelemetryCard report={report} />

      {/* Current Pollutants / Air Quality Scale Segmented Tab Switcher */}
      <div className="vg-subcard mt-4 rounded-xl border border-slate-300 bg-slate-50/70 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 sm:text-sm">
              Measured Pollutants &amp; Severity Scale
            </h3>
            <p className="vg-muted-text text-xs text-slate-700">
              All 6 criteria pollutants in µg/m³ plus CAMS dust &amp; aerosol optical depth when available.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Air quality pollutant and scale tabs"
            className="inline-flex rounded-lg border border-slate-300 bg-white p-1"
          >
            <button
              id="aq-tab-pollutants"
              type="button"
              role="tab"
              aria-selected={aqTab === "pollutants"}
              aria-controls="aq-panel-pollutants"
              onClick={() => setAqTab("pollutants")}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                aqTab === "pollutants"
                  ? "bg-[#0B4F9C] text-white"
                  : "text-slate-800 hover:bg-slate-100"
              }`}
            >
              Current Pollutants
            </button>
            <button
              id="aq-tab-scale"
              type="button"
              role="tab"
              aria-selected={aqTab === "scale"}
              aria-controls="aq-panel-scale"
              onClick={() => setAqTab("scale")}
              className={`rounded-md px-3 py-1.5 text-xs font-bold transition ${
                aqTab === "scale"
                  ? "bg-[#0B4F9C] text-white"
                  : "text-slate-800 hover:bg-slate-100"
              }`}
            >
              Air Quality Scale
            </button>
          </div>
        </div>

        {aqTab === "pollutants" ? (
          <div
            id="aq-panel-pollutants"
            role="tabpanel"
            aria-labelledby="aq-tab-pollutants"
            className="grid grid-cols-1 gap-3 md:grid-cols-2"
          >
            {pollutantReadings.map((item) => {
              const isGuideOpen = expandedPollutant === item.key;
              return (
                <div
                  key={item.key}
                  className={`vg-subcard overflow-hidden rounded-xl border bg-white ${
                    item.isDominant ? "border-[#0B4F9C]" : "border-slate-300"
                  }`}
                >
                  {/* Top tier color bar */}
                  <div
                    className="h-1.5 w-full"
                    style={{ backgroundColor: item.accentHex }}
                    aria-hidden="true"
                  />
                  <div className="p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-slate-900">
                            {item.name}
                          </span>
                          <span className="vg-muted-text text-xs font-medium text-slate-700">
                            {item.fullName}
                          </span>
                          {item.isDominant && (
                            <span className="vg-badge rounded bg-[#0B4F9C] px-1.5 py-0.5 text-[10px] font-bold text-white">
                              Driver
                            </span>
                          )}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
                          <span className="font-mono text-xl font-black text-slate-900">
                            {item.valueDisplay}
                          </span>
                          <span className="text-xs font-semibold text-slate-800">
                            {item.unit}
                          </span>
                          {item.secondaryValueDisplay && (
                            <span className="vg-muted-text font-mono text-xs font-medium text-slate-700">
                              ({item.secondaryValueDisplay})
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1">
                        <span
                          className={`vg-badge rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${item.badgeClasses}`}
                        >
                          {item.tierLabel}
                        </span>
                        {typeof item.subIndex === "number" && (
                          <span className="vg-muted-text font-mono text-[11px] font-semibold text-slate-700">
                            Sub-AQI {item.subIndex}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-slate-200 pt-2">
                      <span className="vg-muted-text text-xs font-semibold text-slate-700">
                        {item.whoComparison}
                      </span>
                      <button
                        type="button"
                        aria-expanded={isGuideOpen}
                        onClick={() =>
                          setExpandedPollutant((prev) =>
                            prev === item.key ? null : item.key,
                          )
                        }
                        className="vg-secondary-btn inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-bold text-slate-900 hover:bg-slate-100"
                      >
                        Guide
                        {isGuideOpen ? (
                          <ChevronUp className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
                    </div>

                    {isGuideOpen && (
                      <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs font-medium text-slate-800">
                        {item.guide}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            id="aq-panel-scale"
            role="tabpanel"
            aria-labelledby="aq-tab-scale"
            className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3"
          >
            {scaleBands.map((band) => {
              const isCurrent =
                report.aqi >= band.minAqi && report.aqi <= band.maxAqi;
              return (
                <div
                  key={band.rangeLabel}
                  className={`vg-subcard overflow-hidden rounded-xl border bg-white ${
                    isCurrent ? "border-2 border-slate-900" : "border-slate-300"
                  }`}
                >
                  <div
                    className="h-1.5 w-full"
                    style={{ backgroundColor: band.accentHex }}
                    aria-hidden="true"
                  />
                  <div className="p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`vg-badge rounded-full border px-2.5 py-0.5 text-xs font-bold ${band.badgeClasses}`}
                      >
                        {band.category}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {isCurrent && (
                          <span className="vg-badge rounded bg-slate-900 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                            Current
                          </span>
                        )}
                        <span className="font-mono text-xs font-extrabold text-slate-900">
                          {band.rangeLabel}
                        </span>
                      </div>
                    </div>
                    <p className="mt-2 text-xs font-medium text-slate-800">
                      {band.healthGuidance}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 24-Hour Clean-Air Ventilation Window Chart, Scrubber & Hourly Accordion */}
      <div className="mt-5">
        <VentilationChart
          hourlyForecast={report.hourlyForecast}
          standard={report.standard}
          bestVentilationWindow={report.bestVentilationWindow}
        />
      </div>

      {/* Multi-Horizon Washout, Day/Night Split, Sub-Day & 10-Day Forecast */}
      <ExtendedForecastPanel report={report} />

      {/* Sun & Moon Astronomy + Health & Activity Risk Matrix */}
      <AstronomyAndHealthPanel report={report} />
    </section>
  );
}
