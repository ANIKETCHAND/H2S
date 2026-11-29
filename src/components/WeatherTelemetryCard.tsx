"use client";

import React from "react";
import {
  Cloud,
  CloudFog,
  CloudRain,
  Compass,
  Droplet,
  Droplets,
  Eye,
  Gauge,
  Home,
  Layers,
  Sparkles,
  Sun,
  Thermometer,
  Wind,
} from "lucide-react";
import type { AirQualityReport } from "@/types/contracts";
import {
  formatCloudCeiling,
  formatNumber,
  formatPressureTendency,
  getWeatherSourceBadge,
} from "@/utils";

interface WeatherTelemetryCardProps {
  report: AirQualityReport;
  highContrast?: boolean;
}

/**
 * Displays live Google Weather or Open-Meteo atmospheric metrics in a serene
 * One UI 2x3 frosted-glass tile grid with secondary dispersion & comfort telemetry.
 */
export function WeatherTelemetryCard({
  report,
  highContrast = false,
}: WeatherTelemetryCardProps) {
  const { weather } = report;
  const badge = getWeatherSourceBadge(weather.weatherSource);
  const currentBlh = report.hourlyForecast[0]?.boundaryLayerHeightM;
  const tendency = formatPressureTendency(weather.pressureTendency);
  const iconTone = highContrast ? "text-black" : "text-sky-200";
  const warmIconTone = highContrast ? "text-black" : "text-amber-300";

  return (
    <div
      aria-label="Live atmospheric and weather telemetry"
      className="atmos-card-soft mt-5 p-4 sm:p-5"
    >
      <div className="atmos-divider mb-3.5 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Cloud className={`h-4 w-4 ${iconTone}`} aria-hidden="true" />
          <h3 className="atmos-ink text-xs font-extrabold uppercase tracking-wider sm:text-sm">
            Atmospheric &amp; Weather Conditions
          </h3>
          <span className="vg-badge atmos-hc-solid atmos-ink rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-xs font-bold">
            {weather.conditionText}
          </span>
        </div>

        <span
          className={`vg-badge inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${badge.classes}`}
        >
          {badge.label}
        </span>
      </div>

      {/* Primary 2x3 One UI Frosted Metric Bento Tiles */}
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3">
        {/* 1. Feels Like + Temperature */}
        <div className="atmos-card-soft flex min-w-0 flex-col justify-between p-3.5">
          <div>
            <div className="vg-muted-text atmos-muted flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
              <Thermometer className={`h-3.5 w-3.5 ${warmIconTone}`} aria-hidden="true" />
              Feels Like
            </div>
            <div className="atmos-display-num atmos-ink mt-1.5 text-2xl font-bold sm:text-3xl">
              {formatNumber(weather.feelsLikeC, 1)} °C
            </div>
          </div>
          <div className="atmos-divider mt-2.5 flex items-baseline justify-between gap-2 border-t pt-2 text-xs">
            <span className="vg-muted-text atmos-muted font-semibold">
              Temperature
            </span>
            <span className="atmos-ink font-mono font-bold">
              {formatNumber(weather.temperatureC, 1)} °C
            </span>
          </div>
        </div>

        {/* 2. RealFeel Shade + UV Index */}
        <div className="atmos-card-soft flex flex-col justify-between p-3.5">
          <div>
            <div className="vg-muted-text atmos-muted flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
              <Sun className={`h-3.5 w-3.5 ${warmIconTone}`} aria-hidden="true" />
              {typeof weather.feelsLikeShadeC === "number"
                ? "RealFeel Shade"
                : "Solar UV"}
            </div>
            <div className="atmos-display-num atmos-ink mt-1.5 text-2xl font-bold sm:text-3xl">
              {typeof weather.feelsLikeShadeC === "number"
                ? `${formatNumber(weather.feelsLikeShadeC, 1)} °C`
                : `UV ${formatNumber(weather.uvIndex, 1)}`}
            </div>
          </div>
          <div className="atmos-divider mt-2.5 flex flex-wrap items-baseline justify-between gap-2 border-t pt-2 text-xs">
            <span className="vg-muted-text atmos-muted font-semibold">
              UV Index
            </span>
            <span className="atmos-ink font-mono font-bold">
              {formatNumber(weather.uvIndex, 1)}
              {typeof weather.uvIndexMax === "number"
                ? ` · Max ${formatNumber(weather.uvIndexMax, 1)}`
                : ""}
            </span>
          </div>
        </div>

        {/* 3. Wind & Compass + Wind Gusts */}
        <div className="atmos-card-soft flex flex-col justify-between p-3.5">
          <div>
            <div className="vg-muted-text atmos-muted flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
              <Wind className={`h-3.5 w-3.5 ${iconTone}`} aria-hidden="true" />
              Wind &amp; Compass
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <span
                className="atmos-hc-solid inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/10"
                title={`Wind from ${weather.windCompass} (${Math.round(weather.windDirectionDeg)}°)`}
              >
                <Compass
                  className={`h-4 w-4 ${iconTone}`}
                  style={{ transform: `rotate(${Math.round(weather.windDirectionDeg)}deg)` }}
                  aria-hidden="true"
                />
              </span>
              <span className="atmos-display-num atmos-ink text-lg font-bold sm:text-xl">
                {formatNumber(weather.windSpeedKmh, 1)} km/h {weather.windCompass}
              </span>
            </div>
          </div>
          {typeof weather.windGustsKmh === "number" && (
            <div className="atmos-divider mt-2.5 flex items-baseline justify-between gap-2 border-t pt-2 text-xs">
              <span className="vg-muted-text atmos-muted font-semibold">
                Wind Gusts
              </span>
              <span className="atmos-ink font-mono font-bold">
                {formatNumber(weather.windGustsKmh, 1)} km/h
              </span>
            </div>
          )}
        </div>

        {/* 4. Humidity + Dew Point */}
        <div className="atmos-card-soft flex flex-col justify-between p-3.5">
          <div>
            <div className="vg-muted-text atmos-muted flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
              <Droplets className={`h-3.5 w-3.5 ${iconTone}`} aria-hidden="true" />
              Humidity
            </div>
            <div className="atmos-display-num atmos-ink mt-1.5 text-2xl font-bold sm:text-3xl">
              {Math.round(weather.humidityPct)}%
            </div>
          </div>
          {typeof weather.dewPointC === "number" && (
            <div className="atmos-divider mt-2.5 flex items-baseline justify-between gap-2 border-t pt-2 text-xs">
              <span className="vg-muted-text atmos-muted flex items-center gap-1 font-semibold">
                <Droplet className="h-3 w-3" aria-hidden="true" />
                Dew Point
              </span>
              <span className="atmos-ink font-mono font-bold">
                {formatNumber(weather.dewPointC, 1)} °C
              </span>
            </div>
          )}
        </div>

        {/* 5. Pressure + Cloud Ceiling */}
        <div className="atmos-card-soft flex flex-col justify-between p-3.5">
          <div>
            <div className="vg-muted-text atmos-muted flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
              <Gauge className={`h-3.5 w-3.5 ${iconTone}`} aria-hidden="true" />
              Pressure
            </div>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-2">
              <span className="atmos-display-num atmos-ink text-xl font-bold sm:text-2xl">
                {Math.round(weather.pressureHpa)} hPa
              </span>
              {weather.pressureTendency && (
                <span className="vg-muted-text atmos-muted text-xs font-semibold">
                  {tendency.display}
                </span>
              )}
            </div>
          </div>
          {weather.cloudCeilingM !== undefined && (
            <div className="atmos-divider mt-2.5 flex items-baseline justify-between gap-2 border-t pt-2 text-xs">
              <span className="vg-muted-text atmos-muted flex items-center gap-1 font-semibold">
                <CloudFog className="h-3 w-3" aria-hidden="true" />
                Cloud Ceiling
              </span>
              <span className="atmos-ink font-mono font-bold">
                {formatCloudCeiling(weather.cloudCeilingM)}
              </span>
            </div>
          )}
        </div>

        {/* 6. Visibility + Cloud Cover */}
        <div className="atmos-card-soft flex flex-col justify-between p-3.5">
          <div>
            <div className="vg-muted-text atmos-muted flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider">
              <Eye className={`h-3.5 w-3.5 ${iconTone}`} aria-hidden="true" />
              {typeof weather.visibilityKm === "number" ? "Visibility" : "Sky Clarity"}
            </div>
            <div className="atmos-display-num atmos-ink mt-1.5 text-2xl font-bold sm:text-3xl">
              {typeof weather.visibilityKm === "number"
                ? `${formatNumber(weather.visibilityKm, 1)} km`
                : `${Math.round(weather.cloudCoverPct ?? 0)}%`}
            </div>
          </div>
          {typeof weather.cloudCoverPct === "number" && (
            <div className="atmos-divider mt-2.5 flex items-baseline justify-between gap-2 border-t pt-2 text-xs">
              <span className="vg-muted-text atmos-muted font-semibold">
                Cloud Cover
              </span>
              <span className="atmos-ink font-mono font-bold">
                {Math.round(weather.cloudCoverPct)}%
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Compact Secondary Dispersion & Indoor Comfort Row */}
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="atmos-card-soft px-3.5 py-2.5">
          <div className="vg-muted-text atmos-muted flex items-center gap-1.5 text-[11px] font-semibold">
            <CloudRain className={`h-3.5 w-3.5 ${iconTone}`} aria-hidden="true" />
            Precipitation
          </div>
          <div className="atmos-ink mt-1 font-mono text-sm font-extrabold">
            {Math.round(weather.precipitationProbPct)}%
          </div>
        </div>

        <div className="atmos-card-soft px-3.5 py-2.5">
          <div className="vg-muted-text atmos-muted flex items-center gap-1.5 text-[11px] font-semibold">
            <Layers className={`h-3.5 w-3.5 ${warmIconTone}`} aria-hidden="true" />
            Boundary Layer
          </div>
          <div className="atmos-ink mt-1 font-mono text-sm font-extrabold">
            {typeof currentBlh === "number" ? `${Math.round(currentBlh)} m` : "Est."}
          </div>
        </div>

        {typeof weather.indoorHumidityEstPct === "number" && (
          <div className="atmos-card-soft px-3.5 py-2.5">
            <div className="vg-muted-text atmos-muted flex items-center gap-1.5 text-[11px] font-semibold">
              <Home className={`h-3.5 w-3.5 ${iconTone}`} aria-hidden="true" />
              Indoor Comfort
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-1.5">
              <span className="atmos-ink font-mono text-sm font-extrabold">
                {Math.round(weather.indoorHumidityEstPct)}% ·{" "}
                {weather.indoorComfortLabel ?? "Ideal"}
              </span>
              <span className="vg-muted-text atmos-muted text-[11px] font-medium">
                Est. @ 21°C
              </span>
            </div>
          </div>
        )}

        {typeof weather.solarBrightnessIndex === "number" && (
          <div className="atmos-card-soft px-3.5 py-2.5">
            <div className="vg-muted-text atmos-muted flex items-center gap-1.5 text-[11px] font-semibold">
              <Sparkles className={`h-3.5 w-3.5 ${warmIconTone}`} aria-hidden="true" />
              Solar Brightness
            </div>
            <div className="atmos-ink mt-1 font-mono text-sm font-extrabold">
              {formatNumber(weather.solarBrightnessIndex, 1)} / 10
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
