"use client";

import React from "react";
import {
  Cloud,
  CloudRain,
  Compass,
  Droplets,
  Gauge,
  Layers,
  Sun,
  Thermometer,
  Wind,
} from "lucide-react";
import type { AirQualityReport } from "@/types/contracts";
import { formatNumber, getWeatherSourceBadge } from "@/utils";

interface WeatherTelemetryCardProps {
  report: AirQualityReport;
}

/**
 * Displays live Google Weather or Open-Meteo atmospheric telemetry strip:
 * Temperature, Feels Like, Humidity, Wind Speed + Directional Compass,
 * Pressure, Precipitation %, Boundary Layer Height, UV Index, and Condition.
 */
export function WeatherTelemetryCard({ report }: WeatherTelemetryCardProps) {
  const { weather } = report;
  const badge = getWeatherSourceBadge(weather.weatherSource);
  const currentBlh = report.hourlyForecast[0]?.boundaryLayerHeightM;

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
              className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 bg-slate-50"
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
        </div>
      </div>
    </div>
  );
}
