"use client";

import React, { useId, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Command,
  LocateFixed,
  Search,
  Wind,
  X,
} from "lucide-react";
import type { AqiStandard, SessionStatusResponse } from "@/types/contracts";
import { AuthSessionControls } from "@/components/AuthSessionControls";
import { BrandMark } from "@/components/BrandMark";

interface TopUtilityBarProps {
  currentCity: string;
  standard: AqiStandard;
  isLoadingCity: boolean;
  cityError: string | null;
  session: SessionStatusResponse | null;
  onSearchCity: (city: string) => void;
  onUseCurrentLocation: () => void;
  onChangeStandard: (standard: AqiStandard) => void;
  onDismissError: () => void;
  onOpenSignIn: () => void;
  onSignOut: () => void;
  onOpenCommandPalette?: () => void;
}

export function TopUtilityBar({
  currentCity,
  standard,
  isLoadingCity,
  cityError,
  session,
  onSearchCity,
  onUseCurrentLocation,
  onChangeStandard,
  onDismissError,
  onOpenSignIn,
  onSignOut,
  onOpenCommandPalette,
}: TopUtilityBarProps) {
  const [query, setQuery] = useState(currentCity);
  const [prevCity, setPrevCity] = useState(currentCity);
  const [localValidationError, setLocalValidationError] = useState<string | null>(null);
  const searchErrorId = useId();

  if (prevCity !== currentCity) {
    setPrevCity(currentCity);
    setQuery(currentCity);
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) {
      setLocalValidationError("Please enter a city name to check live air quality.");
      return;
    }
    setLocalValidationError(null);
    onSearchCity(trimmed);
  };

  const activeError = localValidationError ?? cityError;

  return (
    <header className="atmos-glass-bar relative z-30 border-b">
      <div className="mx-auto max-w-7xl px-4 py-2.5 sm:px-6 lg:px-8">
        {/* Primary Single-Row Desktop / Responsive Mobile Frosted Utility Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 xl:flex-nowrap">
          <div className="flex flex-wrap items-center gap-1.5 sm:flex-nowrap">
            <h1 className="atmos-ink text-lg font-extrabold tracking-tight whitespace-nowrap">
              <Link
                href="/"
                className="flex shrink-0 items-center gap-1.5 rounded-2xl transition hover:opacity-90"
              >
                <span className="atmos-hc-solid atmos-ink flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/15">
                  <BrandMark size={20} />
                </span>
                <span>VayuGuard</span>
              </Link>
            </h1>
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="Quick Jump ⌘K — Open command palette, Ctrl+K or Command+K"
                className="atmos-pill"
              >
                <Command className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">Quick Jump</span>
                <kbd
                  aria-hidden="true"
                  className="rounded-full border border-white/25 bg-white/15 px-1.5 py-0.5 font-mono text-[10px] font-bold"
                >
                  ⌘K
                </kbd>
              </button>
            )}
          </div>

          <div className="flex flex-1 flex-wrap items-center justify-between gap-1.5 sm:justify-end xl:flex-nowrap">
            <form
              role="search"
              aria-label="Search city air quality"
              onSubmit={handleSubmit}
              className="flex flex-1 flex-wrap items-center gap-1.5 sm:flex-initial sm:flex-nowrap"
            >
              <label htmlFor="city-search-input" className="sr-only">
                Search city for live air quality
              </label>
              <div className="relative min-w-[140px] flex-1 sm:w-44 sm:flex-initial">
                <Search
                  className="atmos-muted pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="city-search-input"
                  type="search"
                  value={query}
                  aria-invalid={Boolean(activeError)}
                  aria-describedby={activeError ? searchErrorId : undefined}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (localValidationError) setLocalValidationError(null);
                  }}
                  placeholder="Search city..."
                  className="atmos-input w-full rounded-full py-1.5 pr-3 pl-8 text-xs font-medium sm:text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={isLoadingCity}
                className="atmos-primary-btn min-w-[120px] justify-center px-3 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Wind className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{isLoadingCity ? "Checking..." : "Check City"}</span>
              </button>
              <button
                type="button"
                onClick={onUseCurrentLocation}
                disabled={isLoadingCity}
                title="Locate using browser location coordinates"
                aria-label="Locate using my current location"
                className="atmos-pill px-2.5 py-1.5 disabled:opacity-60"
              >
                <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden 2xl:inline">Locate</span>
              </button>
            </form>

            {/* Segmented AQI Standard Pill Toggle */}
            <div
              role="group"
              aria-label="AQI Standard"
              className="atmos-pill-track max-w-full flex-wrap rounded-2xl sm:flex-nowrap sm:rounded-full"
            >
              <button
                type="button"
                aria-pressed={standard === "US_EPA"}
                onClick={() => onChangeStandard("US_EPA")}
                className="atmos-pill"
              >
                US EPA 2024
              </button>
              <button
                type="button"
                aria-pressed={standard === "INDIA_CPCB"}
                onClick={() => onChangeStandard("INDIA_CPCB")}
                className="atmos-pill"
              >
                India CPCB NAQI
              </button>
            </div>

            {/* Auth Session / Sign In */}
            <AuthSessionControls
              session={session}
              showDemoTag
              onOpenSignIn={onOpenSignIn}
              onSignOut={onSignOut}
            />
          </div>
        </div>

        {/* Accessible error alert when city lookup fails (404/400) or empty input */}
        {activeError && (
          <div
            id={searchErrorId}
            role="alert"
            className="atmos-hc-alert mt-2.5 flex items-start justify-between gap-3 rounded-2xl border border-rose-300/60 bg-rose-950/85 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-md"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{activeError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setLocalValidationError(null);
                onDismissError();
              }}
              aria-label="Dismiss air quality search error"
              className="atmos-pill p-1"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
