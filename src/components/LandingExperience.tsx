"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Contrast,
  Eye,
  MapPin,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { APP_CONFIG } from "@/config/app.config";
import type {
  AirQualityReport,
  SessionStatusResponse,
  UserSession,
} from "@/types/contracts";
import {
  WHO_PM25_24H_GUIDELINE,
  formatNumber,
  getAqiVisualMeta,
  getErrorMessage,
  getInversionMeta,
} from "@/utils";
import {
  fetchAirQuality,
  fetchAuthSession,
  signOutSession,
} from "@/components/api";
import {
  AtmosphereBackdrop,
  type AtmosphereTone,
} from "@/components/AtmosphereBackdrop";
import { AuthModal } from "@/components/AuthOnboardingPanel";
import { AuthSessionControls } from "@/components/AuthSessionControls";
import { BrandMark } from "@/components/BrandMark";
import { useAccessibilityPreferences } from "@/components/useAccessibilityPreferences";

/**
 * Pure single-screen One UI sunlit coastal landing page displaying live hero
 * atmospheric telemetry, guest workspace entry, and Demo Family modal sign-in.
 */
export function LandingExperience() {
  const router = useRouter();
  const { highContrast, seniorMode, toggleHighContrast, toggleSeniorMode } =
    useAccessibilityPreferences();

  const [session, setSession] = useState<SessionStatusResponse | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [report, setReport] = useState<AirQualityReport | null>(null);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);
  const [isLoadingTelemetry, setIsLoadingTelemetry] = useState<boolean>(true);

  const loadLandingReport = useCallback(async () => {
    setIsLoadingTelemetry(true);
    setTelemetryError(null);
    try {
      const nextReport = await fetchAirQuality({
        city: APP_CONFIG.defaultCity,
        standard: APP_CONFIG.defaultStandard,
      });
      setReport(nextReport);
    } catch (err) {
      setTelemetryError(
        getErrorMessage(err, "Live atmospheric telemetry is temporarily unavailable."),
      );
    } finally {
      setIsLoadingTelemetry(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    fetchAuthSession()
      .then((res) => {
        if (active) setSession(res);
      })
      .catch(() => {
        if (active) {
          setSession({
            authenticated: false,
            user: null,
          });
        }
      });

    fetchAirQuality({
      city: APP_CONFIG.defaultCity,
      standard: APP_CONFIG.defaultStandard,
    })
      .then((nextReport) => {
        if (active) {
          setReport(nextReport);
          setTelemetryError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setTelemetryError(
            getErrorMessage(
              err,
              "Live atmospheric telemetry is temporarily unavailable.",
            ),
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingTelemetry(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSignedIn = (user: UserSession) => {
    setSession({
      authenticated: true,
      user,
    });
    router.push("/dashboard");
  };

  const handleSignOut = async () => {
    try {
      await signOutSession();
      setSession({
        authenticated: false,
        user: null,
      });
    } catch {
      // Ignore transient network errors cleanly
    }
  };

  // Preserve the sunlit coastal landscape aesthetic on the landing hero
  const tone: AtmosphereTone = "sunny";
  const aqiMeta = report
    ? getAqiVisualMeta(report.aqi, report.standard, report.category)
    : null;
  const inversionMeta = report ? getInversionMeta(report.inversionRisk) : null;
  const todayDaily = report?.dailyForecast?.[0];
  const hiTempC = todayDaily?.tempMaxC ?? report?.dayNight?.daytime.tempMaxC;
  const loTempC =
    todayDaily?.tempMinC ??
    report?.dayNight?.nighttime.tempMinC ??
    report?.dayNight?.daytime.tempMinC;

  return (
    <div
      data-contrast={highContrast ? "high" : "standard"}
      data-senior={seniorMode ? "true" : "false"}
      data-atmos-tone={tone}
      className="vg-root atmos-surface flex min-h-screen flex-col"
      style={
        highContrast
          ? undefined
          : {
              backgroundColor: "var(--atmos-bg-bottom)",
            }
      }
    >
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Minimal Frosted Coastal Top Header */}
      <header
        className="atmos-glass-bar relative z-30 border-b"
        style={
          highContrast
            ? undefined
            : {
                backgroundColor: "rgba(12, 48, 92, 0.76)",
                borderColor: "rgba(255, 255, 255, 0.24)",
              }
        }
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2">
            <div className="atmos-hc-solid atmos-ink flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/15">
              <BrandMark size={20} />
            </div>
            <span className="atmos-ink text-lg font-extrabold tracking-tight sm:text-xl">
              VayuGuard
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 sm:justify-end sm:gap-2">
            <Link
              href="/dashboard"
              className="atmos-primary-btn px-3 py-1.5 text-xs sm:px-3.5 sm:text-sm"
            >
              Live Workspace
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>

            <AuthSessionControls
              session={session}
              onOpenSignIn={() => setAuthModalOpen(true)}
              onSignOut={() => void handleSignOut()}
            />

            <button
              type="button"
              aria-pressed={highContrast}
              onClick={toggleHighContrast}
              className="atmos-pill"
            >
              <Contrast className="h-3.5 w-3.5" aria-hidden="true" />
              High-Contrast
            </button>

            <button
              type="button"
              aria-pressed={seniorMode}
              onClick={toggleSeniorMode}
              className="atmos-pill"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              Simple Senior Mode
            </button>
          </div>
        </div>
      </header>

      <main id="main-content" className="flex flex-1 flex-col">
        <AtmosphereBackdrop
          tone={tone}
          fixed={false}
          heroHeightClass="flex-1 min-h-[calc(100svh-8.25rem)]"
          highContrast={highContrast}
          className="flex flex-1 flex-col"
        >
          <section
            aria-labelledby="landing-hero-heading"
            className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center px-4 py-10 sm:px-6 sm:py-14 lg:px-8"
          >
            {/* Upper-left One UI weather & AQI readout; right coastal sky remains open */}
            <div
              className="relative max-w-xl"
              style={
                highContrast
                  ? undefined
                  : {
                      textShadow: "0 2px 16px rgba(6, 28, 58, 0.52)",
                    }
              }
            >
              {!highContrast && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-x-6 -inset-y-5 z-0 rounded-3xl"
                  style={{
                    background:
                      "radial-gradient(closest-side, rgba(8, 34, 68, 0.58) 0%, rgba(8, 34, 68, 0.36) 62%, transparent 100%)",
                  }}
                />
              )}

              <div className="relative z-10">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="atmos-ink inline-flex items-center gap-1.5 text-base font-bold tracking-tight sm:text-lg">
                    <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {report ? `${report.city}, ${report.country}` : APP_CONFIG.defaultCity}
                  </span>
                  <span className="atmos-card-soft atmos-ink rounded-full px-3 py-1 text-[11px] font-bold tracking-wide">
                    {aqiMeta && report
                      ? `${aqiMeta.standardLabel} · ${report.category}`
                      : "WHO 2021 · US EPA 2024 · India CPCB NAQI"}
                  </span>
                </div>

                <div className="mt-3 flex flex-wrap items-baseline gap-x-5 gap-y-2">
                  <div className="atmos-hero-num atmos-ink text-6xl sm:text-7xl lg:text-[5.5rem]">
                    <span className="sr-only">Current temperature </span>
                    {report ? `${Math.round(report.weather.temperatureC)}°` : "—°"}
                  </div>
                  <div className="flex items-baseline gap-2.5">
                    <span
                      aria-hidden="true"
                      className="atmos-muted text-2xl font-light sm:text-3xl"
                    >
                      ·
                    </span>
                    <div className="atmos-hero-num atmos-ink text-4xl sm:text-5xl lg:text-[3.5rem]">
                      AQI {report ? report.aqi : "—"}
                    </div>
                  </div>
                </div>

                <div className="mt-3 space-y-1.5">
                  {report ? (
                    <p className="atmos-ink text-sm font-semibold sm:text-base">
                      {report.weather.conditionText} · PM2.5{" "}
                      <span className="font-mono font-bold">
                        {formatNumber(report.pollutants.pm25, 1)} µg/m³
                      </span>{" "}
                      <span className="atmos-muted">
                        (
                        {formatNumber(
                          report.pollutants.pm25 / WHO_PM25_24H_GUIDELINE,
                          1,
                        )}
                        x WHO 24h limit)
                      </span>
                    </p>
                  ) : telemetryError && !isLoadingTelemetry ? (
                    <div
                      role="alert"
                      className="atmos-hc-alert inline-flex flex-wrap items-center gap-2 rounded-2xl border border-rose-300/60 bg-rose-950/85 px-3.5 py-2 text-xs font-semibold text-white sm:text-sm"
                    >
                      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{telemetryError}</span>
                      <button
                        type="button"
                        onClick={() => void loadLandingReport()}
                        className="atmos-secondary-btn px-2.5 py-1 text-xs"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Retry
                      </button>
                    </div>
                  ) : (
                    <p className="atmos-ink text-sm font-semibold sm:text-base" aria-live="polite">
                      Loading live telemetry...
                    </p>
                  )}

                  {report && (
                    <p className="atmos-muted flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold sm:text-sm">
                      {typeof hiTempC === "number" && typeof loTempC === "number" && (
                        <span className="font-mono">
                          ↑{Math.round(hiTempC)}° / ↓{Math.round(loTempC)}°
                        </span>
                      )}
                      <span>
                        Feels like{" "}
                        <span className="atmos-ink font-mono font-bold">
                          {formatNumber(report.weather.feelsLikeC, 0)}°
                        </span>
                      </span>
                      {inversionMeta && <span>· {inversionMeta.label}</span>}
                      <span className="hidden sm:inline">
                        · Window: {report.bestVentilationWindow}
                      </span>
                    </p>
                  )}
                </div>

                <div className="mt-6 sm:mt-8">
                  <h1
                    id="landing-hero-heading"
                    className="atmos-ink text-2xl font-extrabold tracking-tight sm:text-4xl lg:text-[2.6rem] lg:leading-[1.12]"
                  >
                    Defend Your Family From Winter Smog &amp; Thermal Inversions
                  </h1>

                  {seniorMode && (
                    <div className="atmos-card atmos-ink mt-4 max-w-xl p-4 text-base font-semibold">
                      Open Live Workspace for safe airing hours &amp; family plan.
                    </div>
                  )}

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <Link
                      href="/dashboard"
                      className="atmos-primary-btn px-5 py-2.5 text-sm sm:px-6 sm:py-3 sm:text-base"
                    >
                      Launch Live Workspace (Guest)
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="atmos-secondary-btn px-5 py-2.5 text-sm sm:px-6 sm:py-3 sm:text-base"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      {session?.authenticated
                        ? "Account Connected"
                        : "Demo Family Sign In"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </AtmosphereBackdrop>
      </main>

      <AuthModal
        open={authModalOpen}
        session={session}
        redirectTo="/dashboard"
        onClose={() => setAuthModalOpen(false)}
        onSignedIn={handleSignedIn}
        onSignedOut={() => {
          setSession({
            authenticated: false,
            user: null,
          });
        }}
      />

      <footer className="atmos-glass-bar border-t py-4">
        <div className="mx-auto flex max-w-7xl flex-col gap-1.5 px-4 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p className="atmos-ink font-semibold">
            VayuGuard · Urban Air Quality &amp; Winter Smog Command
          </p>
          <p className="atmos-muted">
            WHO 2021 · US EPA 2024 · India CPCB NAQI · EPA Exposure Handbook
          </p>
        </div>
      </footer>
    </div>
  );
}
