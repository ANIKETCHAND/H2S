"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Command,
  Contrast,
  Eye,
  LocateFixed,
  LogIn,
  LogOut,
  Search,
  ShieldCheck,
  Wind,
  X,
} from "lucide-react";
import { APP_CONFIG } from "@/config/app.config";
import type {
  AqiStandard,
  HealthStatus,
  SessionStatusResponse,
} from "@/types/contracts";
import { BrandMark } from "@/components/BrandMark";

interface TopUtilityBarProps {
  currentCity: string;
  standard: AqiStandard;
  highContrast: boolean;
  seniorMode: boolean;
  isLoadingCity: boolean;
  cityError: string | null;
  health: HealthStatus | null;
  session: SessionStatusResponse | null;
  onSearchCity: (city: string) => void;
  onUseCurrentLocation: () => void;
  onChangeStandard: (standard: AqiStandard) => void;
  onToggleHighContrast: () => void;
  onToggleSeniorMode: () => void;
  onDismissError: () => void;
  onOpenSignIn: () => void;
  onSignOut: () => void;
  onOpenCommandPalette?: () => void;
}

export function TopUtilityBar({
  currentCity,
  standard,
  highContrast,
  seniorMode,
  isLoadingCity,
  cityError,
  health,
  session,
  onSearchCity,
  onUseCurrentLocation,
  onChangeStandard,
  onToggleHighContrast,
  onToggleSeniorMode,
  onDismissError,
  onOpenSignIn,
  onSignOut,
  onOpenCommandPalette,
}: TopUtilityBarProps) {
  const [query, setQuery] = useState(currentCity);
  const [prevCity, setPrevCity] = useState(currentCity);
  const [localValidationError, setLocalValidationError] = useState<string | null>(null);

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

  const handleQuickCity = (city: string) => {
    setQuery(city);
    setLocalValidationError(null);
    onSearchCity(city);
  };

  const activeError = localValidationError ?? cityError;

  return (
    <header className="vg-card vg-glass-bar relative z-30 border-b border-slate-200">
      <div className="mx-auto max-w-7xl px-4 py-2.5 sm:px-6 lg:px-8">
        {/* Primary Compact Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#0B4F9C] text-white">
              <BrandMark size={20} />
            </div>
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
              VayuGuard
            </h1>
            <Link
              href="/"
              className="vg-secondary-btn inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800 transition hover:bg-slate-100"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              Home
            </Link>
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="Quick Jump ⌘K — Open command palette, Ctrl+K or Command+K"
                className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800 transition hover:border-[#0B4F9C] hover:text-[#0B4F9C]"
              >
                <Command className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
                <span className="hidden sm:inline">Quick Jump</span>
                <kbd
                  aria-hidden="true"
                  className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-800"
                >
                  ⌘K
                </kbd>
              </button>
            )}
          </div>

          <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
            <form
              role="search"
              aria-label="Search city air quality"
              onSubmit={handleSubmit}
              className="flex flex-1 items-center gap-1.5 sm:flex-initial"
            >
              <label htmlFor="city-search-input" className="sr-only">
                Search city for live air quality
              </label>
              <div className="relative min-w-[170px] flex-1 sm:w-52">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-600"
                  aria-hidden="true"
                />
                <input
                  id="city-search-input"
                  type="search"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (localValidationError) setLocalValidationError(null);
                  }}
                  placeholder="Search city..."
                  className="w-full rounded-xl border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-sm font-medium text-slate-900 placeholder:text-slate-600"
                />
              </div>
              <button
                type="submit"
                disabled={isLoadingCity}
                className="vg-primary-btn inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B4F9C] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#083D7A] disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm"
              >
                <Wind className="h-3.5 w-3.5" aria-hidden="true" />
                {isLoadingCity ? "Checking..." : "Check City"}
              </button>
              <button
                type="button"
                onClick={onUseCurrentLocation}
                disabled={isLoadingCity}
                title="Locate using browser location coordinates"
                aria-label="Locate using my current location"
                className="vg-secondary-btn inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 transition hover:bg-slate-50 disabled:opacity-60"
              >
                <LocateFixed className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden xl:inline">Locate</span>
              </button>
            </form>

            {/* Segmented AQI Standard Toggle */}
            <div
              role="group"
              aria-label="AQI Standard"
              className="vg-pill-track"
            >
              <button
                type="button"
                aria-pressed={standard === "US_EPA"}
                onClick={() => onChangeStandard("US_EPA")}
                className="vg-pill-item"
              >
                US EPA 2024
              </button>
              <button
                type="button"
                aria-pressed={standard === "INDIA_CPCB"}
                onClick={() => onChangeStandard("INDIA_CPCB")}
                className="vg-pill-item"
              >
                India CPCB NAQI
              </button>
            </div>

            {/* Auth Session / Sign In */}
            {session?.authenticated && session.user ? (
              <div className="flex items-center gap-1.5">
                <span className="vg-badge inline-flex items-center gap-1.5 rounded-full border border-emerald-700/40 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-950">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{session.user.name}</span>
                  <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-900">
                    {session.user.provider === "google"
                      ? "Google Verified"
                      : "Demo Family"}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="vg-secondary-btn inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 hover:bg-slate-50"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenSignIn}
                className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-full border border-[#0B4F9C]/40 bg-blue-50/70 px-3 py-1 text-xs font-bold text-[#0B4F9C] transition hover:bg-blue-100"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                Sign In
              </button>
            )}
          </div>
        </div>

        {/* Slim Secondary Utility Line: Benchmark Cities + Subtle Status Dots + Accessibility */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs">
          <div className="flex flex-wrap items-center gap-1">
            {APP_CONFIG.quickCities.map((city) => {
              const isActive =
                currentCity.trim().toLowerCase() === city.toLowerCase();
              return (
                <button
                  key={city}
                  type="button"
                  onClick={() => handleQuickCity(city)}
                  aria-pressed={isActive}
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition ${
                    isActive
                      ? "bg-[#0B4F9C] text-white"
                      : "text-slate-700 hover:bg-slate-100 hover:text-slate-950"
                  }`}
                >
                  {city}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {health && (
              <div
                className="vg-senior-hide vg-muted-text hidden items-center gap-3 pr-1 text-[11px] font-semibold text-slate-600 lg:flex"
                aria-label="System service status"
              >
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${
                      health.database ? "bg-emerald-600" : "bg-red-600"
                    }`}
                  />
                  {health.database ? "DB Ready" : "DB Offline"}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${
                      health.aiConfigured ? "bg-blue-600" : "bg-slate-500"
                    }`}
                  />
                  {health.aiConfigured ? "Gemini Live" : "Fallback AI"}
                </span>
              </div>
            )}

            <button
              type="button"
              aria-pressed={highContrast}
              onClick={onToggleHighContrast}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold transition ${
                highContrast
                  ? "border-black bg-black text-white"
                  : "border-slate-200 bg-white text-slate-900 hover:bg-slate-50"
              }`}
            >
              <Contrast className="h-3.5 w-3.5" aria-hidden="true" />
              High-Contrast
            </button>

            <button
              type="button"
              aria-pressed={seniorMode}
              onClick={onToggleSeniorMode}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold transition ${
                seniorMode
                  ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                  : "border-slate-200 bg-white text-slate-900 hover:bg-slate-50"
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Simple Senior Mode
            </button>
          </div>
        </div>

        {/* Accessible error alert when city lookup fails (404/400) or empty input */}
        {activeError && (
          <div
            role="alert"
            className="mt-2.5 flex items-start justify-between gap-3 rounded-xl border-2 border-red-700 bg-red-50 px-3.5 py-2 text-sm font-semibold text-red-950"
          >
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-800" aria-hidden="true" />
              <span>{activeError}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setLocalValidationError(null);
                onDismissError();
              }}
              aria-label="Dismiss air quality search error"
              className="rounded p-0.5 text-red-900 hover:bg-red-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
