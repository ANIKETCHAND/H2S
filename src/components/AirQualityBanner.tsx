"use client";

import React from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Clock,
  Flame,
  Info,
  Layers,
  MapPin,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { AirQualityReport, PollutantKey } from "@/types/contracts";
import {
  POLLUTANT_META,
  WHO_PM25_24H_GUIDELINE,
  formatNumber,
  formatObservedTime,
  getAqiVisualMeta,
  getInversionMeta,
  getSourceLabel,
  getStandardLabel,
} from "@/utils";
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
  if (!report && isLoading) {
    return (
      <section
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

  const pollutantKeys: PollutantKey[] = ["pm25", "pm10", "no2", "o3", "so2", "co"];

  return (
    <section
      aria-labelledby="aq-banner-heading"
      className={`vg-card rounded-2xl border border-slate-300 border-l-8 ${aqiMeta.borderClasses} bg-white p-5 shadow-xs sm:p-6`}
    >
      {/* Top Location & Source Metadata Row */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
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

        {/* Paired AQI Badge: Color + Icon + Number + Category + Standard */}
        <div
          className={`flex items-center gap-3 rounded-xl border-2 px-4 py-2.5 ${aqiMeta.badgeClasses}`}
        >
          <SeverityIcon severity={aqiMeta.severityLevel} className="h-8 w-8 shrink-0" />
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-3xl font-black tracking-tight">
                {report.aqi}
              </span>
              <span className="text-sm font-extrabold uppercase tracking-wide">
                {aqiMeta.label}
              </span>
            </div>
            <div className="text-xs font-bold">
              {aqiMeta.standardLabel} · {peerStandardLabel}: {peerAqiValue}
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

      {/* Google Weather & Atmospheric Conditions Strip */}
      <WeatherTelemetryCard report={report} />

      {/* 6-Pollutant Telemetry Grid */}
      <div className="mt-4">
        <h3 className="sr-only">Measured Pollutant Concentrations</h3>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {pollutantKeys.map((key) => {
            const meta = POLLUTANT_META[key];
            const value = report.pollutants[key];
            const isDominant = report.dominantPollutant === key;
            return (
              <div
                key={key}
                className={`vg-subcard rounded-xl border p-3 ${
                  isDominant
                    ? "border-[#0B4F9C] bg-blue-50/70"
                    : "border-slate-300 bg-white"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-800">{meta.name}</span>
                  {isDominant && (
                    <span className="rounded bg-[#0B4F9C] px-1.5 py-0.5 text-[10px] font-bold text-white">
                      Driver
                    </span>
                  )}
                </div>
                <div className="mt-1 flex items-baseline gap-1">
                  <span className="font-mono text-lg font-extrabold text-slate-900">
                    {key === "co"
                      ? formatNumber(value / 1000, 2)
                      : formatNumber(value, 1)}
                  </span>
                  <span className="text-xs font-medium text-slate-700">{meta.unit}</span>
                </div>
                <div className="vg-muted-text mt-0.5 text-[11px] text-slate-700">
                  {meta.who24h}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 24-Hour Clean-Air Ventilation Window Chart + Scrubber + Activity Safety Matrix */}
      <div className="mt-5">
        <VentilationChart
          hourlyForecast={report.hourlyForecast}
          standard={report.standard}
          bestVentilationWindow={report.bestVentilationWindow}
        />
      </div>
    </section>
  );
}
