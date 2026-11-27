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
}

/**
 * Displays live Google Weather or Open-Meteo atmospheric metrics in a calm,
 * AccuWeather-inspired hairline-divided primary + secondary layout.
 */
export function WeatherTelemetryCard({ report }: WeatherTelemetryCardProps) {
  const { weather } = report;
  const badge = getWeatherSourceBadge(weather.weatherSource);
  const currentBlh = report.hourlyForecast[0]?.boundaryLayerHeightM;
  const tendency = formatPressureTendency(weather.pressureTendency);

  const hasExtendedDetails =
    typeof weather.feelsLikeShadeC === "number" ||
    typeof weather.windGustsKmh === "number" ||
    typeof weather.dewPointC === "number" ||
    typeof weather.indoorHumidityEstPct === "number" ||
    typeof weather.cloudCoverPct === "number" ||
    typeof weather.visibilityKm === "number" ||
    weather.cloudCeilingM !== undefined ||
    typeof weather.solarBrightnessIndex === "number";

  return (
    <div
      aria-label="Live atmospheric and weather telemetry"
      className="vg-subcard mt-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Cloud className="h-4 w-4 text-[#0B4F9C]" aria-hidden="true" />
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-900 sm:text-sm">
            Atmospheric &amp; Weather Conditions
          </h3>
          <span className="vg-badge rounded-full border border-slate-300 bg-slate-50 px-2.5 py-0.5 text-xs font-bold text-slate-900">
            {weather.conditionText}
          </span>
        </div>

        <span
          className={`vg-badge inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${badge.classes}`}
        >
          {badge.label}
        </span>
      </div>

      {/* Primary 8 conditions — clean hairline grid without nested box borders */}
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        <div className="border-b border-slate-100 pb-2.5">
          <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <Thermometer className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
            Temperature
          </div>
          <div className="mt-1 font-mono text-lg font-extrabold text-slate-900">
            {formatNumber(weather.temperatureC, 1)} °C
          </div>
        </div>

        <div className="border-b border-slate-100 pb-2.5">
          <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <Thermometer className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
            Feels Like
          </div>
          <div className="mt-1 font-mono text-lg font-extrabold text-slate-900">
            {formatNumber(weather.feelsLikeC, 1)} °C
          </div>
        </div>

        <div className="border-b border-slate-100 pb-2.5">
          <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <Droplets className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
            Humidity
          </div>
          <div className="mt-1 font-mono text-lg font-extrabold text-slate-900">
            {Math.round(weather.humidityPct)}%
          </div>
        </div>

        <div className="border-b border-slate-100 pb-2.5">
          <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <Wind className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
            Wind &amp; Compass
          </div>
          <div className="mt-1 flex items-center gap-1.5 font-mono text-sm font-extrabold text-slate-900 sm:text-base">
            <span
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-50"
              title={`Wind from ${weather.windCompass} (${Math.round(weather.windDirectionDeg)}°)`}
            >
              <Compass
                className="h-3.5 w-3.5 text-[#0B4F9C]"
                style={{ transform: `rotate(${Math.round(weather.windDirectionDeg)}deg)` }}
                aria-hidden="true"
              />
            </span>
            <span>
              {formatNumber(weather.windSpeedKmh, 1)} km/h {weather.windCompass}
            </span>
          </div>
        </div>

        <div className="border-b border-slate-100 pb-2.5 sm:border-b-0 sm:pb-0">
          <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <Gauge className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
            Pressure
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-2">
            <span className="font-mono text-base font-extrabold text-slate-900 sm:text-lg">
              {Math.round(weather.pressureHpa)} hPa
            </span>
            {weather.pressureTendency && (
              <span className="vg-muted-text text-[11px] font-semibold text-slate-600">
                {tendency.display}
              </span>
            )}
          </div>
        </div>

        <div className="border-b border-slate-100 pb-2.5 sm:border-b-0 sm:pb-0">
          <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <CloudRain className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
            Precipitation
          </div>
          <div className="mt-1 font-mono text-base font-extrabold text-slate-900 sm:text-lg">
            {Math.round(weather.precipitationProbPct)}%
          </div>
        </div>

        <div>
          <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <Layers className="h-3.5 w-3.5 text-amber-800" aria-hidden="true" />
            Boundary Layer
          </div>
          <div className="mt-1 font-mono text-base font-extrabold text-slate-900 sm:text-lg">
            {typeof currentBlh === "number" ? `${Math.round(currentBlh)} m` : "Est."}
          </div>
        </div>

        <div>
          <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
            <Sun className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
            UV Index
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-2">
            <span className="font-mono text-base font-extrabold text-slate-900 sm:text-lg">
              {formatNumber(weather.uvIndex, 1)}
            </span>
            {typeof weather.uvIndexMax === "number" && (
              <span className="vg-muted-text text-[11px] font-semibold text-slate-600">
                Max {formatNumber(weather.uvIndexMax, 1)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Secondary atmospheric & comfort metrics — compact hairline strip */}
      {hasExtendedDetails && (
        <div className="mt-3.5 grid grid-cols-2 gap-x-6 gap-y-2.5 border-t border-slate-200 pt-3.5 sm:grid-cols-4">
          {typeof weather.feelsLikeShadeC === "number" && (
            <div>
              <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                <Sun className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                RealFeel Shade
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {formatNumber(weather.feelsLikeShadeC, 1)} °C
              </div>
            </div>
          )}

          {typeof weather.windGustsKmh === "number" && (
            <div>
              <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                <Wind className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                Wind Gusts
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {formatNumber(weather.windGustsKmh, 1)} km/h
              </div>
            </div>
          )}

          {typeof weather.dewPointC === "number" && (
            <div>
              <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                <Droplet className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
                Dew Point
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {formatNumber(weather.dewPointC, 1)} °C
              </div>
            </div>
          )}

          {typeof weather.indoorHumidityEstPct === "number" && (
            <div>
              <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                <Home className="h-3.5 w-3.5 text-teal-800" aria-hidden="true" />
                Indoor Comfort
              </div>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-1.5">
                <span className="font-mono text-sm font-bold text-slate-900">
                  {Math.round(weather.indoorHumidityEstPct)}% ·{" "}
                  {weather.indoorComfortLabel ?? "Ideal"}
                </span>
                <span className="vg-muted-text text-[11px] font-medium text-slate-600">
                  Est. @ 21°C
                </span>
              </div>
            </div>
          )}

          {typeof weather.cloudCoverPct === "number" && (
            <div>
              <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                <Cloud className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                Cloud Cover
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {Math.round(weather.cloudCoverPct)}%
              </div>
            </div>
          )}

          {typeof weather.visibilityKm === "number" && (
            <div>
              <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                <Eye className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
                Visibility
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {formatNumber(weather.visibilityKm, 1)} km
              </div>
            </div>
          )}

          {weather.cloudCeilingM !== undefined && (
            <div>
              <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                <CloudFog className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
                Cloud Ceiling
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {formatCloudCeiling(weather.cloudCeilingM)}
              </div>
            </div>
          )}

          {typeof weather.solarBrightnessIndex === "number" && (
            <div>
              <div className="vg-muted-text flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                <Sparkles className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                Solar Brightness
              </div>
              <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
                {formatNumber(weather.solarBrightnessIndex, 1)} / 10
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
