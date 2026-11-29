"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Contrast,
  Eye,
  LogIn,
  LogOut,
  MapPin,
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
import { BrandMark } from "@/components/BrandMark";
import { useAccessibilityPreferences } from "@/components/useAccessibilityPreferences";

/**
 * Pure single-screen One UI sunlit coastal landing page displaying live hero
 * atmospheric telemetry, guest workspace entry, and modal Google / Demo sign-in.
 */
export function LandingExperience() {
  const router = useRouter();
  const { highContrast, seniorMode, toggleHighContrast, toggleSeniorMode } =
    useAccessibilityPreferences();

  const [session, setSession] = useState<SessionStatusResponse | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [report, setReport] = useState<AirQualityReport | null>(null);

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
            googleOAuthConfigured: false,
          });
        }
      });

    fetchAirQuality({
      city: APP_CONFIG.defaultCity,
      standard: APP_CONFIG.defaultStandard,
    })
      .then((nextReport) => {
        if (active) setReport(nextReport);
      })
      .catch(() => {
        // Silently retain connecting telemetry placeholder if upstream fetch is unavailable
      });

    return () => {
      active = false;
    };
  }, []);

  const handleSignedIn = (user: UserSession) => {
    setSession((prev) => ({
      authenticated: true,
      user,
      googleOAuthConfigured: prev?.googleOAuthConfigured ?? false,
    }));
    router.push("/dashboard");
  };

  const handleSignOut = async () => {
    try {
      await signOutSession();
      setSession((prev) => ({
        authenticated: false,
        user: null,
        googleOAuthConfigured: prev?.googleOAuthConfigured ?? false,
      }));
    } catch {
      // Ignore transient network errors cleanly
    }
  };

  // Preserve the user-requested sunlit coastal landscape aesthetic on the landing hero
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
                backgroundColor: "rgba(16, 62, 114, 0.56)",
                borderColor: "rgba(255, 255, 255, 0.22)",
              }
        }
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="atmos-hc-solid atmos-ink flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-white/15">
              <BrandMark size={20} />
            </div>
            <span className="atmos-ink text-lg font-extrabold tracking-tight sm:text-xl">
              VayuGuard
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/dashboard"
              className="atmos-primary-btn px-3.5 py-1.5 text-xs sm:text-sm"
            >
              Live Workspace
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>

            {session?.authenticated && session.user ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="vg-badge atmos-hc-solid inline-flex items-center gap-1.5 rounded-full border border-emerald-300/45 bg-emerald-950/60 px-2.5 py-1 text-xs font-bold text-white">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  {session.user.name}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="atmos-pill"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="atmos-pill"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                Sign In
              </button>
            )}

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
                      textShadow: "0 2px 16px rgba(8, 36, 72, 0.36)",
                    }
              }
            >
              {!highContrast && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-x-6 -inset-y-5 z-0 rounded-full"
                  style={{
                    background:
                      "radial-gradient(closest-side, rgba(14, 58, 108, 0.32) 0%, rgba(14, 58, 108, 0.14) 60%, transparent 100%)",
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
                  <p className="atmos-ink text-sm font-semibold sm:text-base">
                    {report ? (
                      <>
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
                      </>
                    ) : (
                      <span aria-live="polite">
                        Connecting live weather &amp; WHO 24h limit atmospheric telemetry...
                      </span>
                    )}
                  </p>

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

                  <p className="atmos-muted mt-3 max-w-xl text-sm font-medium leading-relaxed sm:text-base">
                    Live smog forecasts, boundary-layer inversion tracking, and
                    personalized household clean-air guidance.
                  </p>

                  {seniorMode && (
                    <div className="atmos-card atmos-ink mt-4 max-w-xl p-4 text-base font-semibold">
                      Plain-Language Guide: Open the Live Workspace for your
                      city&apos;s safe window hours and family clean-air plan.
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
                        : "Continue with Google / Demo"}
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
          setSession((prev) => ({
            authenticated: false,
            user: null,
            googleOAuthConfigured: prev?.googleOAuthConfigured ?? false,
          }));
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
