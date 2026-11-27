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
 * Displays live Google Weather or Open-Meteo atmospheric telemetry strip:
 * 8 primary tiles (Temperature, Feels Like, Humidity, Wind & Compass, Pressure + Tendency,
 * Precipitation, Boundary Layer, UV Index) plus extended AccuWeather meteorology cards
 * (RealFeel Shade, Wind Gusts, Dew Point, Indoor Comfort, Cloud Cover, Visibility,
 * Cloud Ceiling, Solar Brightness).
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
      className="vg-subcard mt-4 rounded-xl border border-slate-300 bg-slate-50/75 p-4"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Cloud className="h-4 w-4 text-[#0B4F9C]" aria-hidden="true" />
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800 sm:text-sm">
            Atmospheric &amp; Weather Conditions
          </h3>
          <span className="vg-badge rounded-full border border-slate-400 bg-white px-2.5 py-0.5 text-xs font-bold text-slate-900">
            {weather.conditionText}
          </span>
        </div>

        <span
          className={`vg-badge inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${badge.classes}`}
        >
          {badge.label}
        </span>
      </div>

      {/* Primary 8-tile strip — labels are strictly unique substrings within this card */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
          <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
            <Thermometer className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
            Temperature
          </div>
          <div className="mt-1 font-mono text-base font-extrabold text-slate-900">
            {formatNumber(weather.temperatureC, 1)} °C
          </div>
        </div>

        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
          <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
            <Thermometer className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
            Feels Like
          </div>
          <div className="mt-1 font-mono text-base font-extrabold text-slate-900">
            {formatNumber(weather.feelsLikeC, 1)} °C
          </div>
        </div>

        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
          <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
            <Droplets className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
            Humidity
          </div>
          <div className="mt-1 font-mono text-base font-extrabold text-slate-900">
            {Math.round(weather.humidityPct)}%
          </div>
        </div>

        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
          <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
            <Wind className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
            Wind &amp; Compass
          </div>
          <div className="mt-1 flex items-center gap-1.5 font-mono text-sm font-extrabold text-slate-900">
            <span
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-slate-50"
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

        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
          <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
            <Gauge className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
            Pressure
          </div>
          <div className="mt-1 font-mono text-base font-extrabold text-slate-900">
            {Math.round(weather.pressureHpa)} hPa
          </div>
          {weather.pressureTendency && (
            <div className="vg-muted-text mt-0.5 text-[11px] font-semibold text-slate-700">
              {tendency.display}
            </div>
          )}
        </div>

        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
          <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
            <CloudRain className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
            Precipitation
          </div>
          <div className="mt-1 font-mono text-base font-extrabold text-slate-900">
            {Math.round(weather.precipitationProbPct)}%
          </div>
        </div>

        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
          <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
            <Layers className="h-3.5 w-3.5 text-amber-800" aria-hidden="true" />
            Boundary Layer
          </div>
          <div className="mt-1 font-mono text-base font-extrabold text-slate-900">
            {typeof currentBlh === "number" ? `${Math.round(currentBlh)} m` : "Est."}
          </div>
        </div>

        <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
          <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
            <Sun className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
            UV Index
          </div>
          <div className="mt-1 font-mono text-base font-extrabold text-slate-900">
            {formatNumber(weather.uvIndex, 1)}
          </div>
          {typeof weather.uvIndexMax === "number" && (
            <div className="vg-muted-text mt-0.5 text-[11px] font-semibold text-slate-700">
              Max {formatNumber(weather.uvIndexMax, 1)}
            </div>
          )}
        </div>
      </div>

      {/* Extended AccuWeather Meteorology Strip */}
      {hasExtendedDetails && (
        <div className="mt-2.5 grid grid-cols-2 gap-2.5 border-t border-slate-200 pt-2.5 sm:grid-cols-4 lg:grid-cols-8">
          {typeof weather.feelsLikeShadeC === "number" && (
            <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
              <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
                <Sun className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
                RealFeel Shade
              </div>
              <div className="mt-1 font-mono text-sm font-extrabold text-slate-900">
                {formatNumber(weather.feelsLikeShadeC, 1)} °C
              </div>
            </div>
          )}

          {typeof weather.windGustsKmh === "number" && (
            <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
              <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
                <Wind className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
                Wind Gusts
              </div>
              <div className="mt-1 font-mono text-sm font-extrabold text-slate-900">
                {formatNumber(weather.windGustsKmh, 1)} km/h
              </div>
            </div>
          )}

          {typeof weather.dewPointC === "number" && (
            <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
              <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
                <Droplet className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
                Dew Point
              </div>
              <div className="mt-1 font-mono text-sm font-extrabold text-slate-900">
                {formatNumber(weather.dewPointC, 1)} °C
              </div>
            </div>
          )}

          {typeof weather.indoorHumidityEstPct === "number" && (
            <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
              <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
                <Home className="h-3.5 w-3.5 text-teal-800" aria-hidden="true" />
                Indoor Comfort
              </div>
              <div className="mt-1 font-mono text-sm font-extrabold text-slate-900">
                {Math.round(weather.indoorHumidityEstPct)}% ·{" "}
                {weather.indoorComfortLabel ?? "Ideal"}
              </div>
              <div className="vg-muted-text mt-0.5 text-[11px] font-medium text-slate-700">
                Est. @ 21°C
              </div>
            </div>
          )}

          {typeof weather.cloudCoverPct === "number" && (
            <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
              <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
                <Cloud className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
                Cloud Cover
              </div>
              <div className="mt-1 font-mono text-sm font-extrabold text-slate-900">
                {Math.round(weather.cloudCoverPct)}%
              </div>
            </div>
          )}

          {typeof weather.visibilityKm === "number" && (
            <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
              <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
                <Eye className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
                Visibility
              </div>
              <div className="mt-1 font-mono text-sm font-extrabold text-slate-900">
                {formatNumber(weather.visibilityKm, 1)} km
              </div>
            </div>
          )}

          {weather.cloudCeilingM !== undefined && (
            <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
              <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
                <CloudFog className="h-3.5 w-3.5 text-slate-700" aria-hidden="true" />
                Cloud Ceiling
              </div>
              <div className="mt-1 font-mono text-sm font-extrabold text-slate-900">
                {formatCloudCeiling(weather.cloudCeilingM)}
              </div>
            </div>
          )}

          {typeof weather.solarBrightnessIndex === "number" && (
            <div className="vg-subcard rounded-lg border border-slate-300 bg-white p-2.5">
              <div className="vg-muted-text flex items-center gap-1 text-[11px] font-bold text-slate-700">
                <Sparkles className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                Solar Brightness
              </div>
              <div className="mt-1 font-mono text-sm font-extrabold text-slate-900">
                {formatNumber(weather.solarBrightnessIndex, 1)} / 10
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
