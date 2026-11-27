"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  Bike,
  Car,
  Flower2,
  Gauge,
  Home,
  Moon,
  Sparkles,
  Sun,
  Sunrise,
  Sunset,
  Wind,
} from "lucide-react";
import type {
  AirQualityReport,
  HealthOutlookCard,
  HealthOutlookKey,
} from "@/types/contracts";
import {
  computeDailyHealthOutlook,
  formatClockTime,
  formatDurationHoursMinutes,
  getHealthCardVisualMeta,
} from "@/utils";

interface AstronomyAndHealthPanelProps {
  report: AirQualityReport;
}

function HealthCardIcon({
  cardKey,
  className,
}: {
  cardKey: HealthOutlookKey;
  className?: string;
}) {
  switch (cardKey) {
    case "asthma":
      return <Wind className={className} aria-hidden="true" />;
    case "sinus_pressure":
      return <Gauge className={className} aria-hidden="true" />;
    case "dust_dander":
      return <Sparkles className={className} aria-hidden="true" />;
    case "outdoor_running":
      return <Activity className={className} aria-hidden="true" />;
    case "cycling":
      return <Bike className={className} aria-hidden="true" />;
    case "driving_visibility":
      return <Car className={className} aria-hidden="true" />;
    case "window_airing":
      return <Home className={className} aria-hidden="true" />;
    case "pollen":
      return <Flower2 className={className} aria-hidden="true" />;
  }
}

function parseMinutesFromClock(clockStr: string): number | null {
  const parts = /^(\d{2}):(\d{2})$/.exec(clockStr);
  if (!parts?.[1] || !parts[2]) return null;
  return Number(parts[1]) * 60 + Number(parts[2]);
}

function computeSolarProgress(
  observedIso: string,
  sunriseIso: string,
  sunsetIso: string,
): { ratio: number; isDaylight: boolean } {
  const obsMin = parseMinutesFromClock(formatClockTime(observedIso));
  const riseMin = parseMinutesFromClock(formatClockTime(sunriseIso));
  const setMin = parseMinutesFromClock(formatClockTime(sunsetIso));

  if (obsMin === null || riseMin === null || setMin === null || setMin <= riseMin) {
    return { ratio: 0.52, isDaylight: true };
  }
  if (obsMin < riseMin) return { ratio: 0, isDaylight: false };
  if (obsMin > setMin) return { ratio: 1, isDaylight: false };
  return {
    ratio: (obsMin - riseMin) / (setMin - riseMin),
    isDaylight: true,
  };
}

/**
 * Displays Sun & Moon Astronomy and an AccuWeather-inspired 8-card Health & Activity
 * overview grid paired with an expandable factor breakdown drawer.
 */
export function AstronomyAndHealthPanel({ report }: AstronomyAndHealthPanelProps) {
  const astronomy = report.astronomy;
  const healthCards = report.allergyHealth;
  const pollen = report.pollen;

  const [selectedKey, setSelectedKey] = useState<HealthOutlookKey | null>(
    healthCards?.[0]?.key ?? null,
  );

  const activeCard: HealthOutlookCard | null = useMemo(() => {
    if (!healthCards || healthCards.length === 0) return null;
    return healthCards.find((c) => c.key === selectedKey) ?? healthCards[0] ?? null;
  }, [healthCards, selectedKey]);

  const multiDayBars = useMemo(() => {
    if (!activeCard || !report.dailyForecast || report.dailyForecast.length === 0) {
      return [];
    }
    return computeDailyHealthOutlook(activeCard, report.dailyForecast, report.standard);
  }, [activeCard, report.dailyForecast, report.standard]);

  if (!astronomy && (!healthCards || healthCards.length === 0) && !pollen) {
    return null;
  }

  // Solar arc geometry (semicircle center at (130, 96), radius 86)
  const solar = astronomy
    ? computeSolarProgress(
        report.observedAtIso,
        astronomy.sunriseIso,
        astronomy.sunsetIso,
      )
    : { ratio: 0.5, isDaylight: true };
  const radius = 86;
  const cxCenter = 130;
  const cyCenter = 96;
  const theta = Math.PI * (1 - solar.ratio);
  const sunX = cxCenter + radius * Math.cos(theta);
  const sunY = cyCenter - radius * Math.sin(theta);

  const pollenSpecies = pollen?.available
    ? [
        { name: "Alder", value: pollen.alder },
        { name: "Birch", value: pollen.birch },
        { name: "Grass", value: pollen.grass },
        { name: "Mugwort", value: pollen.mugwort },
        { name: "Olive", value: pollen.olive },
        { name: "Ragweed", value: pollen.ragweed },
      ].filter(
        (item): item is { name: string; value: number } =>
          typeof item.value === "number" && Number.isFinite(item.value),
      )
    : [];

  return (
    <div
      id="astronomy-health-section"
      aria-labelledby="astronomy-health-heading"
      className="mt-6 space-y-5 border-t border-slate-200 pt-6"
    >
      <div className="flex items-center gap-2">
        <Sun className="h-4 w-4 text-amber-700" aria-hidden="true" />
        <h3
          id="astronomy-health-heading"
          className="text-sm font-extrabold uppercase tracking-wider text-slate-900 sm:text-base"
        >
          Sun &amp; Moon Astronomy + Health &amp; Activity Outlook
        </h3>
      </div>

      {/* Sun & Moon Astronomy Cards — clean flat hairline stat rows */}
      {astronomy && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Solar Arc & Daylight */}
          <div className="vg-subcard rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-900 sm:text-sm">
              <Sunrise className="h-4 w-4 text-amber-700" aria-hidden="true" />
              Solar Arc &amp; Daylight
            </h4>

            <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row sm:items-center">
              <svg
                viewBox="0 0 260 116"
                aria-hidden="true"
                className="h-24 w-48 shrink-0"
              >
                <line
                  x1="20"
                  y1={cyCenter}
                  x2="240"
                  y2={cyCenter}
                  stroke="#CBD5E1"
                  strokeWidth="2"
                />
                <path
                  d={`M ${cxCenter - radius} ${cyCenter} A ${radius} ${radius} 0 0 1 ${cxCenter + radius} ${cyCenter}`}
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth="2.5"
                  strokeDasharray="5 5"
                />
                {solar.ratio > 0 && (
                  <path
                    d={`M ${cxCenter - radius} ${cyCenter} A ${radius} ${radius} 0 0 1 ${sunX.toFixed(1)} ${sunY.toFixed(1)}`}
                    fill="none"
                    stroke="#B45309"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                )}
                <circle cx={cxCenter - radius} cy={cyCenter} r="4" fill="#0B4F9C" />
                <circle cx={cxCenter + radius} cy={cyCenter} r="4" fill="#0B4F9C" />
                <circle
                  cx={sunX}
                  cy={sunY}
                  r="8"
                  fill={solar.isDaylight ? "#D97706" : "#334155"}
                  stroke="#FFFFFF"
                  strokeWidth="2.5"
                />
              </svg>

              <div className="grid w-full grid-cols-2 gap-x-5 gap-y-2.5 text-xs">
                <div className="border-b border-slate-100 pb-2">
                  <span className="vg-muted-text flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                    <Sunrise className="h-3.5 w-3.5 text-amber-700" aria-hidden="true" />
                    Sunrise
                  </span>
                  <span className="mt-0.5 block font-mono text-sm font-extrabold text-slate-900">
                    {formatClockTime(astronomy.sunriseIso)}
                  </span>
                </div>

                <div className="border-b border-slate-100 pb-2">
                  <span className="vg-muted-text flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                    <Sunset className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
                    Sunset
                  </span>
                  <span className="mt-0.5 block font-mono text-sm font-extrabold text-slate-900">
                    {formatClockTime(astronomy.sunsetIso)}
                  </span>
                </div>

                <div>
                  <span className="vg-muted-text block text-[11px] font-semibold text-slate-600">
                    Daylight
                  </span>
                  <span className="mt-0.5 block font-mono text-sm font-extrabold text-slate-900">
                    {formatDurationHoursMinutes(astronomy.daylightDurationSec)}
                  </span>
                </div>

                <div>
                  <span className="vg-muted-text block text-[11px] font-semibold text-slate-600">
                    Sunshine
                  </span>
                  <span className="mt-0.5 block font-mono text-sm font-extrabold text-slate-900">
                    {formatDurationHoursMinutes(astronomy.sunshineDurationSec)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Lunar Phase & Moonrise/Moonset */}
          <div className="vg-subcard flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <h4 className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-slate-900 sm:text-sm">
              <Moon className="h-4 w-4 text-[#0B4F9C]" aria-hidden="true" />
              Lunar Cycle &amp; Illumination
            </h4>

            <div className="my-3 flex items-center gap-4">
              <div
                className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-white"
                aria-hidden="true"
              >
                <Moon className="h-6 w-6 text-amber-300" />
              </div>
              <div>
                <div className="text-base font-extrabold text-slate-900">
                  {astronomy.moonPhaseLabel}
                </div>
                <div className="vg-muted-text text-xs font-semibold text-slate-600 sm:text-sm">
                  Illumination{" "}
                  <span className="font-mono font-extrabold text-slate-900">
                    {typeof astronomy.moonIlluminationPct === "number"
                      ? `${Math.round(astronomy.moonIlluminationPct)}%`
                      : "—"}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-6 border-t border-slate-100 pt-2.5 text-xs">
              <div>
                <span className="vg-muted-text block text-[11px] font-semibold text-slate-600">
                  Moonrise
                </span>
                <span className="mt-0.5 block font-mono text-sm font-extrabold text-slate-900">
                  {formatClockTime(astronomy.moonriseIso)}
                </span>
              </div>
              <div>
                <span className="vg-muted-text block text-[11px] font-semibold text-slate-600">
                  Moonset
                </span>
                <span className="mt-0.5 block font-mono text-sm font-extrabold text-slate-900">
                  {formatClockTime(astronomy.moonsetIso)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Health & Activity Risk Matrix — crisp AccuWeather-style overview cards */}
      {healthCards && healthCards.length > 0 && (
        <div className="vg-subcard rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <h4 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-slate-900 sm:text-sm">
            Health &amp; Activity Risk Matrix
          </h4>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {healthCards.map((card) => {
              const visual = getHealthCardVisualMeta(card);
              const isSelected = activeCard?.key === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  aria-expanded={isSelected}
                  aria-controls="health-card-detail-drawer"
                  onClick={() => setSelectedKey(card.key)}
                  className={`vg-subcard flex w-full flex-col gap-2.5 rounded-xl border p-3.5 text-left transition ${
                    isSelected
                      ? "border-2 border-[#0B4F9C] bg-blue-50/45"
                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-xs font-extrabold text-slate-900 sm:text-sm">
                      <HealthCardIcon
                        cardKey={card.key}
                        className="h-4 w-4 shrink-0 text-[#0B4F9C]"
                      />
                      {card.label}
                    </span>
                    <span
                      className={`vg-badge shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${visual.badgeClasses}`}
                    >
                      {card.tier}
                    </span>
                  </div>

                  {/* AccuWeather-style 2px horizontal severity bar */}
                  <div
                    className="h-[2px] w-full overflow-hidden rounded-full bg-slate-200"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${visual.fillPct}%`,
                        backgroundColor: visual.barColorHex,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Card Breakdown & Multi-Day Outlook Drawer */}
          {activeCard && (
            <div
              id="health-card-detail-drawer"
              className="vg-subcard mt-3.5 rounded-xl border border-slate-200 bg-slate-50/60 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <HealthCardIcon
                    cardKey={activeCard.key}
                    className="h-4 w-4 text-[#0B4F9C]"
                  />
                  <h5 className="text-sm font-extrabold text-slate-900">
                    {activeCard.label} — Factor Breakdown
                  </h5>
                  <span
                    className={`vg-badge rounded-full border px-2.5 py-0.5 text-xs font-bold ${getHealthCardVisualMeta(activeCard).badgeClasses}`}
                  >
                    {activeCard.tier}
                  </span>
                </div>
                <span className="vg-muted-text font-mono text-xs font-bold text-slate-700">
                  {activeCard.available === false
                    ? "N/A"
                    : `${Math.round(activeCard.score)}/100`}
                </span>
              </div>

              <p className="mt-2 text-xs font-medium leading-relaxed text-slate-800 sm:text-sm">
                {activeCard.reason}
              </p>
              {activeCard.note && (
                <p className="vg-muted-text mt-1 text-xs font-medium text-slate-600">
                  {activeCard.note}
                </p>
              )}

              {/* Pollen species breakdown when Pollen & Allergens is selected */}
              {activeCard.key === "pollen" && pollen && (
                <div className="mt-3 border-t border-slate-200 pt-3">
                  {pollen.available && pollenSpecies.length > 0 ? (
                    <div className="grid grid-cols-2 gap-x-5 gap-y-2 text-xs sm:grid-cols-3 lg:grid-cols-6">
                      {pollenSpecies.map((item) => (
                        <div key={item.name}>
                          <span className="vg-muted-text block font-semibold text-slate-600">
                            {item.name}
                          </span>
                          <span className="font-mono font-extrabold text-slate-900">
                            {item.value.toFixed(1)} grains/m³
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="vg-muted-text text-xs font-semibold text-slate-700">
                      {pollen.note}
                    </p>
                  )}
                </div>
              )}

              {/* 5-Day Outlook */}
              {multiDayBars.length > 0 &&
                !(activeCard.key === "pollen" && pollen?.available === false) && (
                  <div className="mt-3 border-t border-slate-200 pt-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900">
                        5-Day Outlook ({activeCard.label})
                      </span>
                      <span className="vg-muted-text text-[11px] font-medium text-slate-600">
                        Days 1–5 forecast
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                      {multiDayBars.map((bar) => {
                        const barVisual = getHealthCardVisualMeta({
                          ...activeCard,
                          score: bar.score,
                          tier: bar.tier,
                        });
                        return (
                          <div
                            key={bar.dateIso}
                            className="vg-subcard rounded-lg border border-slate-200 bg-white p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-bold text-slate-900">
                                {bar.dayLabel}
                              </span>
                              <span className="font-mono font-bold text-slate-800">
                                {bar.score}
                              </span>
                            </div>
                            <div
                              className="my-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200"
                              aria-hidden="true"
                            >
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${barVisual.fillPct}%`,
                                  backgroundColor: barVisual.barColorHex,
                                }}
                              />
                            </div>
                            <div className="vg-muted-text text-[11px] font-semibold text-slate-600">
                              {bar.tier}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
