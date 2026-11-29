"use client";

import React, { useRef, useState } from "react";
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
  errorMessage?: string | null;
  onRetry?: () => void;
  seniorMode: boolean;
  highContrast?: boolean;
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

function resolveLuminousAccent(
  severity: ReturnType<typeof getAqiVisualMeta>["severityLevel"],
  highContrast: boolean,
  fallbackHex: string,
): string {
  if (highContrast) return fallbackHex;
  switch (severity) {
    case "good":
      return "#34D399";
    case "moderate":
      return "#FBBF24";
    case "usg":
      return "#FB923C";
    case "unhealthy":
      return "#F87171";
    case "very_unhealthy":
      return "#C084FC";
    case "hazardous":
      return "#FB7185";
  }
}

export function AirQualityBanner({
  report,
  isLoading,
  errorMessage = null,
  onRetry,
  seniorMode,
  highContrast = false,
}: AirQualityBannerProps) {
  const [aqTab, setAqTab] = useState<"pollutants" | "scale">("pollutants");
  const [expandedPollutant, setExpandedPollutant] = useState<string | null>(null);
  const aqTabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleAqTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    const tabs: Array<"pollutants" | "scale"> = ["pollutants", "scale"];
    let nextIndex = index;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    if (nextTab) {
      setAqTab(nextTab);
      aqTabRefs.current[nextIndex]?.focus();
    }
  };

  if (!report && isLoading) {
    return (
      <section
        id="aq-banner-section"
        aria-labelledby="aq-banner-heading"
        className="atmos-card scroll-mt-16 p-6"
      >
        <h2 id="aq-banner-heading" className="atmos-ink text-lg font-extrabold">
          Live Smog &amp; Winter Inversion Command
        </h2>
        <p className="atmos-muted mt-2 text-sm font-medium" aria-live="polite">
          Loading live atmospheric telemetry and air quality forecast...
        </p>
      </section>
    );
  }

  if (!report) {
    return (
      <section
        id="aq-banner-section"
        aria-labelledby="aq-banner-heading"
        className="atmos-card scroll-mt-16 p-6"
      >
        <h2 id="aq-banner-heading" className="atmos-ink text-lg font-extrabold">
          Live Smog &amp; Winter Inversion Command
        </h2>
        <p className="atmos-muted mt-2 text-sm font-medium">
          {errorMessage ?? "Air quality telemetry is temporarily unavailable."}
        </p>
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="atmos-primary-btn mt-4 px-4 py-2 text-xs sm:text-sm"
          >
            Retry Air Quality Telemetry
          </button>
        )}
      </section>
    );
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

  const ventilationHint =
    report.inversionRisk === "high" || report.inversionRisk === "severe"
      ? "Peak mixing only"
      : "Brief cross-ventilation safe";

  // 3-ring concentric gauge progress math
  const maxScale = report.standard === "INDIA_CPCB" ? 500 : 350;
  const gaugeProgress = Math.min(1, Math.max(0.06, report.aqi / maxScale));
  const outerR = 54;
  const midR = 42;
  const innerR = 30;
  const outerCirc = 2 * Math.PI * outerR;
  const midCirc = 2 * Math.PI * midR;
  const innerCirc = 2 * Math.PI * innerR;
  const ringAccentHex = resolveLuminousAccent(
    aqiMeta.severityLevel,
    highContrast,
    aqiMeta.accentHex,
  );

  return (
    <section
      id="aq-banner-section"
      aria-labelledby="aq-banner-heading"
      className="scroll-mt-16 space-y-6"
    >
      {/* Hero Atmospheric Display Card */}
      <div className="atmos-card p-5 sm:p-7">
        {/* Location & Live Source Header */}
        <div className="atmos-divider flex flex-wrap items-start justify-between gap-4 border-b pb-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id="aq-banner-heading"
                className="atmos-ink flex items-center gap-2 text-2xl font-extrabold tracking-tight sm:text-3xl"
              >
                <MapPin className="h-5 w-5 shrink-0" aria-hidden="true" />
                {report.city}, {report.country}
              </h2>
              <span
                className={`vg-badge inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${sourceMeta.classes}`}
              >
                {sourceMeta.label}
              </span>
            </div>
            <p className="vg-muted-text atmos-muted text-xs font-medium sm:text-sm">
              <span className="font-mono">
                {report.lat.toFixed(2)}, {report.lon.toFixed(2)}
              </span>{" "}
              · {formatObservedTime(report.observedAtIso)}
              {isLoading ? " · Updating..." : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`vg-badge inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-extrabold ${aqiMeta.badgeClasses}`}
            >
              <SeverityIcon severity={aqiMeta.severityLevel} className="h-4 w-4 shrink-0" />
              <span>{aqiMeta.label}</span>
              <span aria-hidden="true">·</span>
              <span>
                {aqiMeta.standardLabel} ({peerStandardLabel}: {peerAqiValue})
              </span>
            </span>
          </div>
        </div>

        {/* One UI Oversized Hero Temp + AQI Readout & 3-Ring Gauge */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-6">
          <div className="min-w-0 flex-1 space-y-4">
            <div className="flex flex-wrap items-center gap-5 sm:gap-7">
              {/* Temperature Hero Metric */}
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="atmos-hero-num atmos-ink text-5xl sm:text-6xl lg:text-7xl">
                    {Math.round(report.weather.temperatureC)}°
                  </span>
                  <div className="space-y-0.5">
                    <div className="atmos-ink text-sm font-bold sm:text-base">
                      {report.weather.conditionText}
                    </div>
                    <div className="atmos-muted text-xs font-medium">
                      Feels like {formatNumber(report.weather.feelsLikeC, 0)}°C
                    </div>
                  </div>
                </div>
              </div>

              <div
                aria-hidden="true"
                className="atmos-divider hidden h-14 border-l sm:block"
              />

              {/* AQI Hero Metric */}
              <div className="flex items-baseline gap-2.5">
                <span className="atmos-hero-num atmos-ink text-5xl sm:text-6xl lg:text-7xl">
                  {report.aqi}
                </span>
                <div className="space-y-0.5">
                  <span className="atmos-muted block text-xs font-extrabold uppercase tracking-wider">
                    AQI
                  </span>
                  <span className="atmos-ink block text-xs font-semibold sm:text-sm">
                    {POLLUTANT_META[report.dominantPollutant].name} driver
                  </span>
                </div>
              </div>
            </div>

            {/* 6-Band Scale Progress + Health Advisory */}
            <div className="max-w-2xl space-y-2">
              <div className="grid grid-cols-6 gap-1.5" aria-hidden="true">
                {scaleBands.map((band) => {
                  const isActive =
                    report.aqi >= band.minAqi && report.aqi <= band.maxAqi;
                  const bandColor = resolveLuminousAccent(
                    band.severityLevel,
                    highContrast,
                    band.accentHex,
                  );
                  return (
                    <div
                      key={band.rangeLabel}
                      className={`h-2 rounded-full transition ${
                        isActive
                          ? highContrast
                            ? "ring-2 ring-black ring-offset-1"
                            : "ring-2 ring-white ring-offset-1 ring-offset-transparent"
                          : "opacity-45"
                      }`}
                      style={{ backgroundColor: bandColor }}
                    />
                  );
                })}
              </div>
              <p className="sr-only">
                Current air quality is {report.aqi} ({aqiMeta.label}) under{" "}
                {aqiMeta.standardLabel}.
              </p>
              <details className="group text-xs">
                <summary className="vg-muted-text atmos-muted inline-flex cursor-pointer items-center gap-1.5 font-semibold hover:underline">
                  <span>Health Advisory</span>
                  <ChevronDown
                    className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="vg-muted-text atmos-muted mt-1 leading-relaxed sm:text-sm">
                  {report.healthAdvisory}
                </p>
              </details>
            </div>
          </div>

          {/* 3-Ring Concentric Dotted Circular AQI Gauge */}
          <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
            <svg
              viewBox="0 0 132 132"
              aria-hidden="true"
              className="h-32 w-32 -rotate-90"
            >
              <circle
                cx="66"
                cy="66"
                r={outerR}
                fill="none"
                stroke="currentColor"
                className="atmos-ink opacity-20"
                strokeWidth="4.5"
                strokeDasharray="2 5"
              />
              <circle
                cx="66"
                cy="66"
                r={outerR}
                fill="none"
                stroke={ringAccentHex}
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeDasharray={`${(outerCirc * gaugeProgress).toFixed(1)} ${outerCirc.toFixed(1)}`}
              />
              <circle
                cx="66"
                cy="66"
                r={midR}
                fill="none"
                stroke="currentColor"
                className="atmos-ink opacity-20"
                strokeWidth="2.5"
                strokeDasharray="2 6"
              />
              <circle
                cx="66"
                cy="66"
                r={midR}
                fill="none"
                stroke={ringAccentHex}
                strokeOpacity="0.72"
                strokeWidth="2.5"
                strokeDasharray={`${(midCirc * Math.min(1, gaugeProgress * 0.92)).toFixed(1)} ${midCirc.toFixed(1)}`}
              />
              <circle
                cx="66"
                cy="66"
                r={innerR}
                fill="none"
                stroke="currentColor"
                className="atmos-ink opacity-15"
                strokeWidth="2"
                strokeDasharray="1.5 4.5"
              />
              <circle
                cx="66"
                cy="66"
                r={innerR}
                fill="none"
                stroke={ringAccentHex}
                strokeOpacity="0.5"
                strokeWidth="2"
                strokeDasharray={`${(innerCirc * Math.min(1, gaugeProgress * 0.85)).toFixed(1)} ${innerCirc.toFixed(1)}`}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="atmos-display-num atmos-ink text-3xl font-bold tracking-tight">
                {report.aqi}
              </span>
              <span className="vg-muted-text atmos-muted text-[10px] font-extrabold uppercase tracking-wider">
                AQI
              </span>
            </div>
          </div>
        </div>

        {/* Simple Senior Mode Plain-Language Callout */}
        {seniorMode && (
          <div className="atmos-card-soft mt-5 border-2 border-white/55 p-4 sm:p-5">
            <p className="atmos-ink text-base font-extrabold">
              Plain-Language Summary for Today:
            </p>
            <p className="atmos-ink mt-1 text-base font-medium leading-relaxed">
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

        {/* Command Metrics Strip: 3 Frosted Translucent Insight Tiles */}
        <div className="mt-5 grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* WHO 2021 Exceedance */}
          <div className="atmos-card-soft p-4">
            <div className="vg-muted-text atmos-muted text-[11px] font-bold uppercase tracking-wider">
              WHO 2021 Guideline Exceedance
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="atmos-display-num atmos-ink text-2xl font-bold sm:text-3xl">
                {formatNumber(whoMultiplier, 1)}x
              </span>
              <span className="atmos-muted text-xs font-semibold">
                WHO 24h limit (15 µg/m³)
              </span>
            </div>
            <p className="vg-muted-text atmos-muted mt-1.5 text-xs">
              Driver:{" "}
              <strong className="atmos-ink">
                {POLLUTANT_META[report.dominantPollutant].name}
              </strong>{" "}
              ({getStandardLabel(report.standard)})
            </p>
          </div>

          {/* Winter Inversion Trap Risk */}
          <div className="atmos-card-soft p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="vg-muted-text atmos-muted text-[11px] font-bold uppercase tracking-wider">
                Winter Inversion Trap Risk
              </span>
              <span
                className={`vg-badge inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${inversionMeta.classes}`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                {inversionMeta.label}
              </span>
            </div>
            <p className="atmos-ink mt-1.5 font-mono text-sm font-extrabold">
              Wind {formatNumber(report.weather.windSpeedKmh, 1)} km/h · Mixing{" "}
              {typeof report.hourlyForecast[0]?.boundaryLayerHeightM === "number"
                ? `${Math.round(report.hourlyForecast[0].boundaryLayerHeightM)} m`
                : "Est."}
            </p>
            <details className="group mt-1 text-xs">
              <summary className="vg-muted-text atmos-muted inline-flex cursor-pointer items-center gap-1 font-semibold hover:underline">
                <span>Details</span>
                <ChevronDown
                  className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <p className="atmos-ink mt-1 leading-relaxed">
                {report.inversionReason}
              </p>
            </details>
          </div>

          {/* Best Ventilation Window */}
          <div className="atmos-card-soft p-4">
            <div className="atmos-muted flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
              <span
                aria-hidden="true"
                className="h-2 w-2 rounded-full bg-emerald-400"
              />
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              Best Ventilation Window
            </div>
            <p className="atmos-ink mt-1.5 font-mono text-base font-extrabold">
              {report.bestVentilationWindow}
            </p>
            <p className="vg-muted-text atmos-muted mt-1 text-xs font-medium">
              {ventilationHint}
            </p>
          </div>
        </div>

        {/* Live Weather & Extended Conditions One UI Bento Grid */}
        <WeatherTelemetryCard report={report} highContrast={highContrast} />

        {/* Current Pollutants / Air Quality Scale Segmented Tab Switcher */}
        <div className="atmos-divider mt-6 border-t pt-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h3 className="atmos-ink text-xs font-extrabold uppercase tracking-wider sm:text-sm">
              Measured Pollutants &amp; Severity Scale
            </h3>

            <div
              role="tablist"
              aria-label="Air quality pollutant and scale tabs"
              className="atmos-pill-track max-w-full flex-wrap"
            >
              <button
                ref={(el) => {
                  aqTabRefs.current[0] = el;
                }}
                id="aq-tab-pollutants"
                type="button"
                role="tab"
                aria-selected={aqTab === "pollutants"}
                aria-controls="aq-panel-pollutants"
                tabIndex={aqTab === "pollutants" ? 0 : -1}
                data-active={aqTab === "pollutants" ? "true" : "false"}
                onClick={() => setAqTab("pollutants")}
                onKeyDown={(e) => handleAqTabKeyDown(e, 0)}
                className="atmos-pill"
              >
                Current Pollutants
              </button>
              <button
                ref={(el) => {
                  aqTabRefs.current[1] = el;
                }}
                id="aq-tab-scale"
                type="button"
                role="tab"
                aria-selected={aqTab === "scale"}
                aria-controls="aq-panel-scale"
                tabIndex={aqTab === "scale" ? 0 : -1}
                data-active={aqTab === "scale" ? "true" : "false"}
                onClick={() => setAqTab("scale")}
                onKeyDown={(e) => handleAqTabKeyDown(e, 1)}
                className="atmos-pill"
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
              className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
            >
              {pollutantReadings.map((item) => {
                const isGuideOpen = expandedPollutant === item.key;
                const barAccent = highContrast
                  ? item.accentHex
                  : item.key === "pm25" || item.key === "pm10"
                    ? "#FBBF24"
                    : item.key === "dust" || item.key === "aerosolOpticalDepth"
                      ? "#FB923C"
                      : "#7DD3FC";
                return (
                  <div
                    key={item.key}
                    className={`atmos-card-soft overflow-hidden ${
                      item.isDominant
                        ? highContrast
                          ? "ring-2 ring-black"
                          : "ring-1 ring-white/60"
                        : ""
                    }`}
                  >
                    <div
                      className="h-1 w-full"
                      style={{ backgroundColor: barAccent }}
                      aria-hidden="true"
                    />
                    <div className="p-3.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="atmos-ink text-sm font-extrabold">
                              {item.name}
                            </span>
                            {item.isDominant && (
                              <span className="vg-badge rounded-full border border-sky-700 bg-sky-50 px-2 py-0.5 text-[10px] font-extrabold text-sky-950">
                                Driver
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
                            <span className="atmos-display-num atmos-ink text-2xl font-bold">
                              {item.valueDisplay}
                            </span>
                            <span className="atmos-muted text-xs font-semibold">
                              {item.unit}
                            </span>
                            {item.secondaryValueDisplay && (
                              <span className="vg-muted-text atmos-muted font-mono text-[11px] font-medium">
                                ({item.secondaryValueDisplay})
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <span
                            className={`vg-badge rounded-full border px-2 py-0.5 text-[11px] font-bold ${item.badgeClasses}`}
                          >
                            {item.tierLabel}
                          </span>
                          {typeof item.subIndex === "number" && (
                            <span className="vg-muted-text atmos-muted font-mono text-[11px] font-semibold">
                              Sub-AQI {item.subIndex}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="atmos-divider mt-2.5 flex items-center justify-between gap-2 border-t pt-2">
                        <span className="vg-muted-text atmos-muted text-xs font-semibold">
                          {item.whoComparison}
                        </span>
                        <button
                          type="button"
                          aria-expanded={isGuideOpen}
                          aria-controls={`pollutant-guide-${item.key}`}
                          onClick={() =>
                            setExpandedPollutant((prev) =>
                              prev === item.key ? null : item.key,
                            )
                          }
                          className="atmos-pill px-2.5 py-0.5 text-[11px]"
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
                        <p
                          id={`pollutant-guide-${item.key}`}
                          className="vg-muted-text atmos-muted atmos-divider mt-2 border-t pt-2 text-xs font-medium leading-snug"
                        >
                          <strong className="atmos-ink">{item.fullName}:</strong>{" "}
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
              className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3"
            >
              {scaleBands.map((band) => {
                const isCurrent =
                  report.aqi >= band.minAqi && report.aqi <= band.maxAqi;
                const bandColor = resolveLuminousAccent(
                  band.severityLevel,
                  highContrast,
                  band.accentHex,
                );
                return (
                  <div
                    key={band.rangeLabel}
                    className={`atmos-card-soft overflow-hidden ${
                      isCurrent
                        ? highContrast
                          ? "ring-2 ring-black"
                          : "ring-2 ring-white"
                        : ""
                    }`}
                  >
                    <div
                      className="h-1 w-full"
                      style={{ backgroundColor: bandColor }}
                      aria-hidden="true"
                    />
                    <div className="p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`vg-badge rounded-full border px-2.5 py-0.5 text-xs font-bold ${band.badgeClasses}`}
                        >
                          {band.category}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {isCurrent && (
                            <span className="vg-badge rounded-full border border-white bg-white px-2 py-0.5 text-[10px] font-extrabold uppercase text-slate-950">
                              Current
                            </span>
                          )}
                          <span className="atmos-ink font-mono text-xs font-extrabold">
                            {band.rangeLabel}
                          </span>
                        </div>
                      </div>
                      <p className="vg-muted-text atmos-muted mt-2 text-xs font-medium leading-snug">
                        {band.healthGuidance}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 24-Hour Clean-Air Ventilation Window Chart, Scrubber & Hourly Cards */}
      <VentilationChart
        hourlyForecast={report.hourlyForecast}
        standard={report.standard}
        bestVentilationWindow={report.bestVentilationWindow}
        highContrast={highContrast}
      />

      {/* Multi-Horizon Washout, Day/Night Split, Sub-Day & 5-Day Forecast */}
      <ExtendedForecastPanel report={report} highContrast={highContrast} />

      {/* Sun & Moon Astronomy + Health & Activity Risk Matrix */}
      <AstronomyAndHealthPanel report={report} highContrast={highContrast} />
    </section>
  );
}
