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
  highContrast?: boolean;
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

function resolveLuminousBarColor(barColorHex: string, highContrast: boolean): string {
  if (highContrast) return "#000000";
  switch (barColorHex) {
    case "#047857":
      return "#34D399";
    case "#0F766E":
      return "#5EEAD4";
    case "#B45309":
      return "#FBBF24";
    case "#C2410C":
      return "#FB923C";
    case "#B91C1C":
      return "#F87171";
    case "#881337":
      return "#FB7185";
    default:
      return "#94A3B8";
  }
}

/**
 * Displays translucent One UI Sun & Moon Astronomy cards and an 8-card Health & Activity
 * overview matrix paired with an expandable factor breakdown drawer.
 */
export function AstronomyAndHealthPanel({
  report,
  highContrast = false,
}: AstronomyAndHealthPanelProps) {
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

  const warmIconTone = highContrast ? "text-black" : "text-amber-300";
  const coolIconTone = highContrast ? "text-black" : "text-sky-200";

  return (
    <div
      id="astronomy-health-section"
      aria-labelledby="astronomy-health-heading"
      className="atmos-card space-y-5 p-5 sm:p-7"
    >
      <div className="flex items-center gap-2">
        <Sun className={`h-4 w-4 ${warmIconTone}`} aria-hidden="true" />
        <h3
          id="astronomy-health-heading"
          className="atmos-ink text-sm font-extrabold uppercase tracking-wider sm:text-base"
        >
          Sun &amp; Moon Astronomy + Health &amp; Activity Outlook
        </h3>
      </div>

      {/* Sun & Moon Astronomy Cards */}
      {astronomy && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Solar Arc & Daylight */}
          <div className="atmos-card-soft p-4 sm:p-5">
            <h4 className="atmos-ink flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider sm:text-sm">
              <Sunrise className={`h-4 w-4 ${warmIconTone}`} aria-hidden="true" />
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
                  stroke="currentColor"
                  className="atmos-muted opacity-30"
                  strokeWidth="2"
                />
                <path
                  d={`M ${cxCenter - radius} ${cyCenter} A ${radius} ${radius} 0 0 1 ${cxCenter + radius} ${cyCenter}`}
                  fill="none"
                  stroke="currentColor"
                  className="atmos-muted opacity-35"
                  strokeWidth="2.5"
                  strokeDasharray="5 5"
                />
                {solar.ratio > 0 && (
                  <path
                    d={`M ${cxCenter - radius} ${cyCenter} A ${radius} ${radius} 0 0 1 ${sunX.toFixed(1)} ${sunY.toFixed(1)}`}
                    fill="none"
                    stroke={highContrast ? "#000000" : "#FBBF24"}
                    strokeWidth="3.5"
                    strokeLinecap="round"
                  />
                )}
                <circle
                  cx={cxCenter - radius}
                  cy={cyCenter}
                  r="4"
                  fill={highContrast ? "#000000" : "#7DD3FC"}
                />
                <circle
                  cx={cxCenter + radius}
                  cy={cyCenter}
                  r="4"
                  fill={highContrast ? "#000000" : "#7DD3FC"}
                />
                <circle
                  cx={sunX}
                  cy={sunY}
                  r="8"
                  fill={
                    solar.isDaylight
                      ? highContrast
                        ? "#000000"
                        : "#FBBF24"
                      : "#475569"
                  }
                  stroke={highContrast ? "#FFFFFF" : "#FEF08A"}
                  strokeWidth="2.5"
                />
              </svg>

              <div className="grid w-full grid-cols-2 gap-x-5 gap-y-2.5 text-xs">
                <div className="atmos-divider border-b pb-2">
                  <span className="vg-muted-text atmos-muted flex items-center gap-1 text-[11px] font-semibold">
                    <Sunrise className={`h-3.5 w-3.5 ${warmIconTone}`} aria-hidden="true" />
                    Sunrise
                  </span>
                  <span className="atmos-ink mt-0.5 block font-mono text-sm font-extrabold">
                    {formatClockTime(astronomy.sunriseIso)}
                  </span>
                </div>

                <div className="atmos-divider border-b pb-2">
                  <span className="vg-muted-text atmos-muted flex items-center gap-1 text-[11px] font-semibold">
                    <Sunset className={`h-3.5 w-3.5 ${coolIconTone}`} aria-hidden="true" />
                    Sunset
                  </span>
                  <span className="atmos-ink mt-0.5 block font-mono text-sm font-extrabold">
                    {formatClockTime(astronomy.sunsetIso)}
                  </span>
                </div>

                <div>
                  <span className="vg-muted-text atmos-muted block text-[11px] font-semibold">
                    Daylight
                  </span>
                  <span className="atmos-ink mt-0.5 block font-mono text-sm font-extrabold">
                    {formatDurationHoursMinutes(astronomy.daylightDurationSec)}
                  </span>
                </div>

                <div>
                  <span className="vg-muted-text atmos-muted block text-[11px] font-semibold">
                    Sunshine
                  </span>
                  <span className="atmos-ink mt-0.5 block font-mono text-sm font-extrabold">
                    {formatDurationHoursMinutes(astronomy.sunshineDurationSec)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Lunar Phase & Moonrise/Moonset */}
          <div className="atmos-card-soft flex flex-col justify-between p-4 sm:p-5">
            <h4 className="atmos-ink flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider sm:text-sm">
              <Moon className={`h-4 w-4 ${coolIconTone}`} aria-hidden="true" />
              Lunar Cycle &amp; Illumination
            </h4>

            <div className="my-3 flex items-center gap-4">
              <div
                className="atmos-hc-solid atmos-ink flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-white/30 bg-white/10"
                aria-hidden="true"
              >
                <Moon className={`h-6 w-6 ${warmIconTone}`} />
              </div>
              <div>
                <div className="atmos-ink text-base font-extrabold">
                  {astronomy.moonPhaseLabel}
                </div>
                <div className="vg-muted-text atmos-muted text-xs font-semibold sm:text-sm">
                  Illumination{" "}
                  <span className="atmos-ink font-mono font-extrabold">
                    {typeof astronomy.moonIlluminationPct === "number"
                      ? `${Math.round(astronomy.moonIlluminationPct)}%`
                      : "—"}
                  </span>
                </div>
              </div>
            </div>

            <div className="atmos-divider grid grid-cols-2 gap-x-6 border-t pt-2.5 text-xs">
              <div>
                <span className="vg-muted-text atmos-muted block text-[11px] font-semibold">
                  Moonrise
                </span>
                <span className="atmos-ink mt-0.5 block font-mono text-sm font-extrabold">
                  {formatClockTime(astronomy.moonriseIso)}
                </span>
              </div>
              <div>
                <span className="vg-muted-text atmos-muted block text-[11px] font-semibold">
                  Moonset
                </span>
                <span className="atmos-ink mt-0.5 block font-mono text-sm font-extrabold">
                  {formatClockTime(astronomy.moonsetIso)}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Health & Activity Risk Matrix — 8 frosted cards */}
      {healthCards && healthCards.length > 0 && (
        <div className="atmos-card-soft p-4 sm:p-5">
          <h4 className="atmos-ink mb-3.5 text-xs font-extrabold uppercase tracking-wider sm:text-sm">
            Health &amp; Activity Risk Matrix
          </h4>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {healthCards.map((card) => {
              const visual = getHealthCardVisualMeta(card);
              const isSelected = activeCard?.key === card.key;
              const barColor = resolveLuminousBarColor(visual.barColorHex, highContrast);
              return (
                <button
                  key={card.key}
                  type="button"
                  aria-expanded={isSelected}
                  aria-controls="health-card-detail-drawer"
                  onClick={() => setSelectedKey(card.key)}
                  className={`atmos-card-soft flex w-full flex-col gap-2.5 p-3.5 text-left transition ${
                    isSelected
                      ? highContrast
                        ? "ring-2 ring-black"
                        : "ring-2 ring-white/85"
                      : "hover:bg-white/10"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="atmos-ink flex items-center gap-2 text-xs font-extrabold sm:text-sm">
                      <HealthCardIcon
                        cardKey={card.key}
                        className={`h-4 w-4 shrink-0 ${coolIconTone}`}
                      />
                      {card.label}
                    </span>
                    <span
                      className={`vg-badge shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${visual.badgeClasses}`}
                    >
                      {card.tier}
                    </span>
                  </div>

                  {/* 2.5px horizontal severity bar */}
                  <div
                    className={`h-[3px] w-full overflow-hidden rounded-full ${
                      highContrast ? "bg-slate-200" : "bg-white/20"
                    }`}
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${visual.fillPct}%`,
                        backgroundColor: barColor,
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
              className="atmos-card-soft mt-4 p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <HealthCardIcon
                    cardKey={activeCard.key}
                    className={`h-4 w-4 ${coolIconTone}`}
                  />
                  <h5 className="atmos-ink text-sm font-extrabold">
                    {activeCard.label} — Factor Breakdown
                  </h5>
                  <span
                    className={`vg-badge rounded-full border px-2.5 py-0.5 text-xs font-bold ${getHealthCardVisualMeta(activeCard).badgeClasses}`}
                  >
                    {activeCard.tier}
                  </span>
                </div>
                <span className="vg-muted-text atmos-muted font-mono text-xs font-bold">
                  {activeCard.available === false
                    ? "N/A"
                    : `${Math.round(activeCard.score)}/100`}
                </span>
              </div>

              <p className="atmos-ink mt-2 text-xs font-medium leading-relaxed sm:text-sm">
                {activeCard.reason}
              </p>
              {activeCard.note && (
                <p className="vg-muted-text atmos-muted mt-1 text-xs font-medium">
                  {activeCard.note}
                </p>
              )}

              {/* Pollen species breakdown when Pollen & Allergens is selected */}
              {activeCard.key === "pollen" && pollen && (
                <div className="atmos-divider mt-3 border-t pt-3">
                  {pollen.available && pollenSpecies.length > 0 ? (
                    <div className="grid grid-cols-2 gap-x-5 gap-y-2 text-xs sm:grid-cols-3 lg:grid-cols-6">
                      {pollenSpecies.map((item) => (
                        <div key={item.name}>
                          <span className="vg-muted-text atmos-muted block font-semibold">
                            {item.name}
                          </span>
                          <span className="atmos-ink font-mono font-extrabold">
                            {item.value.toFixed(1)} grains/m³
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="vg-muted-text atmos-muted text-xs font-semibold">
                      {pollen.note}
                    </p>
                  )}
                </div>
              )}

              {/* 5-Day Outlook */}
              {multiDayBars.length > 0 &&
                !(activeCard.key === "pollen" && pollen?.available === false) && (
                  <div className="atmos-divider mt-3 border-t pt-3">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="atmos-ink font-bold">
                        5-Day Outlook ({activeCard.label})
                      </span>
                      <span className="vg-muted-text atmos-muted text-[11px] font-medium">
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
                        const barColor = resolveLuminousBarColor(
                          barVisual.barColorHex,
                          highContrast,
                        );
                        return (
                          <div
                            key={bar.dateIso}
                            className="atmos-card-soft p-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="atmos-ink font-bold">
                                {bar.dayLabel}
                              </span>
                              <span className="atmos-ink font-mono font-bold">
                                {bar.score}
                              </span>
                            </div>
                            <div
                              className={`my-1.5 h-1.5 w-full overflow-hidden rounded-full ${
                                highContrast ? "bg-slate-200" : "bg-white/20"
                              }`}
                              aria-hidden="true"
                            >
                              <div
                                className="h-full rounded-full"
                                style={{
                                  width: `${barVisual.fillPct}%`,
                                  backgroundColor: barColor,
                                }}
                              />
                            </div>
                            <div className="vg-muted-text atmos-muted text-[11px] font-semibold">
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
