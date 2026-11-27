"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  Command,
  Contrast,
  Database,
  Eye,
  LocateFixed,
  LogIn,
  LogOut,
  Search,
  ShieldCheck,
  Sparkles,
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
    <header className="vg-card vg-glass-bar relative z-30 border-b border-slate-300 shadow-xs">
      <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Brand identity + Landing link + single page H1 */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0B4F9C] text-white shadow-xs">
                <BrandMark size={26} />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl font-extrabold tracking-tight text-slate-900 sm:text-2xl">
                    VayuGuard
                  </h1>
                  <Link
                    href="/"
                    className="vg-secondary-btn inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-50 px-2.5 py-0.5 text-xs font-bold text-slate-900 transition hover:bg-slate-100"
                  >
                    <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                    Landing
                  </Link>
                  {onOpenCommandPalette && (
                    <button
                      type="button"
                      onClick={onOpenCommandPalette}
                      aria-label="Quick Jump ⌘K — Open command palette, Ctrl+K or Command+K"
                      className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white/85 px-2.5 py-1 text-xs font-bold text-slate-900 shadow-xs backdrop-blur-md transition hover:border-[#0B4F9C] hover:bg-blue-50"
                    >
                      <Command className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
                      <span className="hidden sm:inline">Quick Jump</span>
                      <kbd
                        aria-hidden="true"
                        className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-slate-900"
                      >
                        ⌘K
                      </kbd>
                    </button>
                  )}
                </div>
                <p className="vg-muted-text text-xs font-medium text-slate-700 sm:text-sm">
                  Urban Air Quality &amp; Winter Smog Command
                </p>
              </div>
            </div>

            {/* Live system health badges (compact on mobile) */}
            {health && (
              <div className="vg-senior-hide hidden items-center gap-2 sm:flex lg:hidden">
                <span
                  className={`vg-badge inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                    health.database
                      ? "border-emerald-700 bg-emerald-50 text-emerald-900"
                      : "border-red-700 bg-red-50 text-red-900"
                  }`}
                >
                  <Database className="h-3.5 w-3.5" aria-hidden="true" />
                  {health.database ? "DB Ready" : "DB Issue"}
                </span>
              </div>
            )}
          </div>

          {/* City Search + Standard & Auth/Accessibility Controls */}
          <div className="flex flex-1 flex-col gap-2.5 lg:max-w-4xl lg:items-end">
            <div className="flex flex-wrap items-center gap-2 lg:justify-end">
              <form
                role="search"
                aria-label="Search city air quality"
                onSubmit={handleSubmit}
                className="flex flex-1 flex-wrap items-center gap-2 sm:flex-nowrap"
              >
                <label htmlFor="city-search-input" className="sr-only">
                  Search city for live air quality
                </label>
                <div className="relative min-w-[200px] flex-1 sm:w-56">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-600"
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
                    placeholder="Search city (e.g. New Delhi, London)"
                    className="w-full rounded-xl border border-slate-400 bg-white py-2 pr-3 pl-9 text-sm font-medium text-slate-900 placeholder:text-slate-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isLoadingCity}
                  className="vg-primary-btn inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B4F9C] px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-[#083D7A] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Wind className="h-4 w-4" aria-hidden="true" />
                  {isLoadingCity ? "Checking..." : "Check City"}
                </button>
                <button
                  type="button"
                  onClick={onUseCurrentLocation}
                  disabled={isLoadingCity}
                  title="Locate using browser location coordinates"
                  aria-label="Locate using my current location"
                  className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-xl border border-slate-400 bg-white px-3 py-2 text-sm font-semibold text-slate-900 transition hover:bg-slate-100 disabled:opacity-60"
                >
                  <LocateFixed className="h-4 w-4" aria-hidden="true" />
                  <span className="hidden xl:inline">Locate</span>
                </button>
              </form>

              {/* Segmented Skiper-UI AQI Standard Toggle Track */}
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

              {/* Auth Session Pill / Sign In */}
              {session?.authenticated && session.user ? (
                <div className="flex items-center gap-1.5">
                  <span className="vg-badge inline-flex items-center gap-1.5 rounded-full border border-emerald-700 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-950">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{session.user.name}</span>
                    <span className="rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] font-extrabold text-slate-900">
                      {session.user.provider === "google"
                        ? "Google Verified"
                        : "Demo Family"}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="vg-secondary-btn inline-flex items-center gap-1 rounded-full border border-slate-400 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 hover:bg-slate-100"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    Sign Out
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={onOpenSignIn}
                  className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-full border border-[#0B4F9C] bg-blue-50 px-3.5 py-1.5 text-xs font-bold text-[#0B4F9C] transition hover:bg-blue-100"
                >
                  <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign In
                </button>
              )}
            </div>

            {/* Quick Cities + Accessibility Modes + System Health */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="vg-muted-text font-semibold text-slate-700">
                  Quick cities:
                </span>
                {APP_CONFIG.quickCities.map((city) => {
                  const isActive =
                    currentCity.trim().toLowerCase() === city.toLowerCase();
                  return (
                    <button
                      key={city}
                      type="button"
                      onClick={() => handleQuickCity(city)}
                      aria-pressed={isActive}
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                        isActive
                          ? "border-[#0B4F9C] bg-[#0B4F9C] text-white shadow-xs"
                          : "border-slate-300 bg-white text-slate-900 hover:border-slate-500 hover:bg-slate-50"
                      }`}
                    >
                      {city}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {health && (
                  <div className="vg-senior-hide hidden items-center gap-1.5 xl:flex">
                    <span
                      className={`vg-badge inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        health.database
                          ? "border-emerald-700 bg-emerald-50 text-emerald-900"
                          : "border-red-700 bg-red-50 text-red-900"
                      }`}
                    >
                      <Database className="h-3 w-3" aria-hidden="true" />
                      DB: {health.database ? "Connected" : "Issue"}
                    </span>
                    <span
                      className={`vg-badge inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        health.aiConfigured
                          ? "border-blue-700 bg-blue-50 text-blue-900"
                          : "border-slate-600 bg-slate-100 text-slate-900"
                      }`}
                    >
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                      {health.aiConfigured ? "Gemini Key Ready" : "Fallback AI Mode"}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  aria-pressed={highContrast}
                  onClick={onToggleHighContrast}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition ${
                    highContrast
                      ? "border-black bg-black text-white"
                      : "border-slate-400 bg-white text-slate-900 hover:bg-slate-100"
                  }`}
                >
                  <Contrast className="h-3.5 w-3.5" aria-hidden="true" />
                  High-Contrast
                </button>

                <button
                  type="button"
                  aria-pressed={seniorMode}
                  onClick={onToggleSeniorMode}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition ${
                    seniorMode
                      ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                      : "border-slate-400 bg-white text-slate-900 hover:bg-slate-100"
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Simple Senior Mode
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Accessible error alert when city lookup fails (404/400) or empty input */}
        {activeError && (
          <div
            role="alert"
            className="mt-3 flex items-start justify-between gap-3 rounded-xl border-2 border-red-700 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-950"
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
