"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Compass,
  Contrast,
  Cpu,
  Eye,
  HeartPulse,
  Layers,
  LogIn,
  LogOut,
  MapPin,
  Search,
  Shield,
  ShieldCheck,
  Sliders,
  Sparkles,
  Thermometer,
  Wind,
} from "lucide-react";
import { APP_CONFIG } from "@/config/app.config";
import {
  CIGARETTE_EQUIVALENT_CAVEAT,
  INDOOR_IO_RATIOS,
} from "@/domain/constants";
import {
  calculateInhaledDoseUg,
  computeDoseCigaretteEquivalents,
} from "@/domain/exposure";
import type {
  AirQualityReport,
  AqiStandard,
  MaskType,
  SessionStatusResponse,
  UserSession,
} from "@/types/contracts";
import {
  WHO_PM25_24H_GUIDELINE,
  formatNumber,
  getAqiVisualMeta,
  getInversionMeta,
  getWeatherSourceBadge,
} from "@/utils";
import {
  ApiClientError,
  fetchAirQuality,
  fetchAuthSession,
  signOutSession,
} from "@/components/api";
import { AtmosphereBackdrop, type AtmosphereTone } from "@/components/AtmosphereBackdrop";
import { AuthModal, AuthOnboardingPanel } from "@/components/AuthOnboardingPanel";
import { BrandMark } from "@/components/BrandMark";
import { useAccessibilityPreferences } from "@/components/useAccessibilityPreferences";

type ExposureTierId = "unfiltered" | "sealed" | "corsi" | "hepa_n95";

const EXPOSURE_TIERS: ReadonlyArray<{
  id: ExposureTierId;
  label: string;
  ioRatio: number;
  maskType: MaskType;
  summary: string;
}> = [
  {
    id: "unfiltered",
    label: "Open Windows",
    ioRatio: INDOOR_IO_RATIOS.naturalWindows,
    maskType: "none",
    summary: "Natural draft infiltration (~75% ambient PM2.5 indoors), unmasked outdoors",
  },
  {
    id: "sealed",
    label: "Sealed + Exhaust",
    ioRatio: INDOOR_IO_RATIOS.sealed,
    maskType: "none",
    summary: "Peak inversion window sealing + cooking hood containment (~40% I/O)",
  },
  {
    id: "corsi",
    label: "DIY Corsi-Rosenthal",
    ioRatio: INDOOR_IO_RATIOS.hepaOrCorsiRosenthal,
    maskType: "surgical",
    summary: "MERV-13 DIY cube filtration (~15% I/O) + surgical mask outdoors",
  },
  {
    id: "hepa_n95",
    label: "HEPA + N95/KN95",
    ioRatio: INDOOR_IO_RATIOS.dualHepaAndCorsiRosenthal,
    maskType: "n95_kn95",
    summary: "Dual clean-room filtration (~10% I/O) + 95% fitted N95 outdoors",
  },
];

const SHOWCASE_STEPS: ReadonlyArray<{
  id: "meteorology" | "gemini" | "tracker";
  stepNumber: string;
  title: string;
  subtitle: string;
  highlights: readonly string[];
  badge: string;
}> = [
  {
    id: "meteorology",
    stepNumber: "01",
    title: "Live Inversion, Comfort & 10-Day Outlook",
    subtitle:
      "Combines criteria pollutants, RealFeel comfort meteorology, boundary-layer height, and multi-horizon forecasts.",
    highlights: [
      "Early detection of shallow thermal inversions",
      "Cleanest 3-hour ventilation windows across 24h & 10-day outlooks",
      "2-hour precipitation washout cast and 8 health/activity indices",
    ],
    badge: "Google Weather + Open-Meteo Live",
  },
  {
    id: "gemini",
    stepNumber: "02",
    title: "Gemini Action Plan & Prompt Inspector",
    subtitle:
      "Generates daily routines, low-cost IAQ hacks, and clean swaps tailored to your family.",
    highlights: [
      "Gemini Structured JSON output with transparent prompt telemetry",
      "One-click tracker logging and simulator testing on every action",
      "Deterministic grounded fallback when offline or unconfigured",
    ],
    badge: "Gemini Structured JSON + Zero-Key Fallback",
  },
  {
    id: "tracker",
    stepNumber: "03",
    title: "Quantified Family & Community Tracker",
    subtitle:
      "Models EPA Exposure Factors Handbook inhaled µg dose and neighborhood emission savings.",
    highlights: [
      "Per-member daily inhalation breakdown across sensitivity groups",
      "Instant presets for HEPA, DIY Corsi-Rosenthal, and clean commute",
      "Persistent SQLite action log with shareable RWA bulletins",
    ],
    badge: "EPA Exposure Factors Handbook + SQLite",
  },
];

/**
 * Serene One UI Concept C landing experience pairing a full-bleed atmospheric
 * hero canvas with frosted-glass live telemetry, quick-check, exposure lab,
 * 3-step architecture showcase, and Google / Demo onboarding.
 */
export function LandingExperience() {
  const router = useRouter();
  const { highContrast, seniorMode, toggleHighContrast, toggleSeniorMode } =
    useAccessibilityPreferences();

  const [session, setSession] = useState<SessionStatusResponse | null>(null);
  const [isLoadingSession, setIsLoadingSession] = useState<boolean>(true);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);

  const [standard, setStandard] = useState<AqiStandard>(APP_CONFIG.defaultStandard);
  const [cityQuery, setCityQuery] = useState<string>(APP_CONFIG.defaultCity);
  const [report, setReport] = useState<AirQualityReport | null>(null);
  const [isLoadingCity, setIsLoadingCity] = useState<boolean>(true);
  const [cityError, setCityError] = useState<string | null>(null);

  const [teaserPm25, setTeaserPm25] = useState<number>(120);
  const [teaserUserEdited, setTeaserUserEdited] = useState<boolean>(false);
  const [teaserTierId, setTeaserTierId] = useState<ExposureTierId>("corsi");

  const [activeStepIndex, setActiveStepIndex] = useState<number>(0);

  const quickSearchId = useId();
  const teaserSliderId = useId();
  const reqCounterRef = useRef<number>(0);

  const loadQuickCity = useCallback(
    async (targetCity: string, targetStandard: AqiStandard) => {
      const reqId = ++reqCounterRef.current;
      setIsLoadingCity(true);
      setCityError(null);
      try {
        const nextReport = await fetchAirQuality({
          city: targetCity,
          standard: targetStandard,
        });
        if (reqId !== reqCounterRef.current) return;
        setReport(nextReport);
        setCityQuery(nextReport.city);
        if (!teaserUserEdited) {
          setTeaserPm25(
            Math.min(350, Math.max(15, Math.round(nextReport.pollutants.pm25))),
          );
        }
      } catch (err) {
        if (reqId !== reqCounterRef.current) return;
        setCityError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to load quick-check air quality for that city.",
        );
      } finally {
        if (reqId === reqCounterRef.current) {
          setIsLoadingCity(false);
        }
      }
    },
    [teaserUserEdited],
  );

  useEffect(() => {
    let active = true;
    const initialReqId = ++reqCounterRef.current;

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
      })
      .finally(() => {
        if (active) setIsLoadingSession(false);
      });

    fetchAirQuality({
      city: APP_CONFIG.defaultCity,
      standard: APP_CONFIG.defaultStandard,
    })
      .then((nextReport) => {
        if (!active || initialReqId !== reqCounterRef.current) return;
        setReport(nextReport);
        setCityQuery(nextReport.city);
        setTeaserPm25(
          Math.min(350, Math.max(15, Math.round(nextReport.pollutants.pm25))),
        );
      })
      .catch((err) => {
        if (!active || initialReqId !== reqCounterRef.current) return;
        setCityError(
          err instanceof ApiClientError
            ? err.message
            : "Unable to load quick-check air quality for that city.",
        );
      })
      .finally(() => {
        if (active && initialReqId === reqCounterRef.current) {
          setIsLoadingCity(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  const handleQuickCitySubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = cityQuery.trim();
    if (!trimmed) {
      setCityError("Enter a city name to run a live air-quality quick-check.");
      return;
    }
    void loadQuickCity(trimmed, standard);
  };

  const handleQuickChip = (city: string) => {
    setTeaserUserEdited(false);
    setCityQuery(city);
    void loadQuickCity(city, standard);
  };

  const handleStandardChange = (nextStandard: AqiStandard) => {
    if (nextStandard === standard) return;
    setStandard(nextStandard);
    void loadQuickCity(report?.city ?? cityQuery, nextStandard);
  };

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
      // Ignore network errors cleanly
    }
  };

  const exposurePreview = useMemo(() => {
    const tier =
      EXPOSURE_TIERS.find((t) => t.id === teaserTierId) ?? EXPOSURE_TIERS[2];
    const outdoorPm25 = teaserPm25;
    const indoorBaseline = outdoorPm25 * INDOOR_IO_RATIOS.naturalWindows;
    const indoorMitigated = outdoorPm25 * (tier?.ioRatio ?? 0.15);

    const baselineDose =
      calculateInhaledDoseUg({
        pm25UgM3: indoorBaseline,
        durationHours: 22,
        activityLevel: "rest",
        maskType: "none",
        sensitivity: "asthma_copd",
      }) +
      calculateInhaledDoseUg({
        pm25UgM3: outdoorPm25,
        durationHours: 2,
        activityLevel: "light",
        maskType: "none",
        sensitivity: "asthma_copd",
      });

    const mitigatedDose =
      calculateInhaledDoseUg({
        pm25UgM3: indoorMitigated,
        durationHours: 22,
        activityLevel: "rest",
        maskType: "none",
        sensitivity: "asthma_copd",
      }) +
      calculateInhaledDoseUg({
        pm25UgM3: outdoorPm25,
        durationHours: 2,
        activityLevel: "light",
        maskType: tier?.maskType ?? "none",
        sensitivity: "asthma_copd",
      });

    const doseSaved = Math.max(0, baselineDose - mitigatedDose);
    const reductionPct =
      baselineDose > 0 ? Math.round((doseSaved / baselineDose) * 100) : 0;
    const cigsAvoided = computeDoseCigaretteEquivalents(doseSaved);

    return {
      tier,
      outdoorPm25,
      indoorBaseline,
      indoorMitigated,
      doseSaved,
      reductionPct,
      cigsAvoided,
    };
  }, [teaserPm25, teaserTierId]);

  const tone: AtmosphereTone = "sunny";
  const aqiMeta = report
    ? getAqiVisualMeta(report.aqi, report.standard, report.category)
    : null;
  const inversionMeta = report ? getInversionMeta(report.inversionRisk) : null;
  const weatherBadge = report
    ? getWeatherSourceBadge(report.weather.weatherSource)
    : null;
  const todayDaily = report?.dailyForecast?.[0];
  const hiTempC = todayDaily?.tempMaxC ?? report?.dayNight?.daytime.tempMaxC;
  const loTempC =
    todayDaily?.tempMinC ??
    report?.dayNight?.nighttime.tempMinC ??
    report?.dayNight?.daytime.tempMinC;
  const activeStep = SHOWCASE_STEPS[activeStepIndex] ?? SHOWCASE_STEPS[0];

  return (
    <div
      data-contrast={highContrast ? "high" : "standard"}
      data-senior={seniorMode ? "true" : "false"}
      data-atmos-tone={tone}
      className="vg-root atmos-surface min-h-screen"
      style={
        highContrast
          ? undefined
          : {
              backgroundColor: "var(--atmos-bg-bottom)",
              backgroundImage:
                "linear-gradient(180deg, var(--atmos-bg-top) 0%, var(--atmos-bg-bottom) 280px, var(--atmos-bg-bottom) 100%)",
            }
      }
    >
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Frosted Glass Top Header */}
      <header
        className="atmos-glass-bar relative z-30 border-b"
        style={
          highContrast
            ? undefined
            : { backgroundColor: "rgba(16, 62, 114, 0.56)" }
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

          <nav
            aria-label="Landing navigation"
            className="flex flex-wrap items-center gap-2 text-xs font-bold sm:text-sm"
          >
            <div className="atmos-pill-track hidden md:inline-flex">
              <a href="#quick-check" className="atmos-pill">
                Quick Check
              </a>
              <a href="#exposure-teaser" className="atmos-pill">
                Exposure Lab
              </a>
              <a href="#solution-showcase" className="atmos-pill">
                How It Works
              </a>
            </div>
            <Link
              href="/dashboard"
              className="atmos-primary-btn px-3.5 py-1.5 text-xs sm:text-sm"
            >
              Live Workspace
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </nav>

          <div className="flex flex-wrap items-center gap-2">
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

      <main id="main-content">
        {/* 1. Full-Viewport Serene One UI Atmospheric Landscape Hero */}
        <AtmosphereBackdrop
          tone={tone}
          fixed={false}
          heroHeightClass="min-h-[88svh]"
          highContrast={highContrast}
        >
          <section
            aria-labelledby="landing-hero-heading"
            className="mx-auto flex min-h-[88svh] max-w-7xl flex-col justify-between px-4 pt-8 pb-24 sm:px-6 sm:pt-12 sm:pb-28 lg:px-8 lg:pt-14"
          >
            {/* Upper-left One UI weather & AQI readout; right sky & coastal figure remain open */}
            <div
              className="relative max-w-xl"
              style={
                highContrast
                  ? undefined
                  : {
                      textShadow: "0 2px 14px rgba(10, 42, 82, 0.42)",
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
                    {report ? `${report.city}, ${report.country}` : cityQuery}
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
                      Plain-Language Guide: Check your city below or open the Live
                      Workspace for your family&apos;s clean-air plan.
                    </div>
                  )}

                  <div className="mt-5 flex flex-wrap items-center gap-3">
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

        {/* Below-the-fold Frosted Glass Concept C Sections */}
        <div className="relative z-20 mx-auto -mt-10 max-w-7xl space-y-6 px-4 pb-12 sm:-mt-14 sm:px-6 lg:px-8">
          {/* 1b. 4 Clean Bento Preview Cards */}
          <section aria-labelledby="bento-features-heading" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2
                id="bento-features-heading"
                className="atmos-ink text-lg font-extrabold tracking-tight sm:text-xl"
              >
                Atmospheric &amp; Family Protection Suite
              </h2>
              <Link href="/dashboard" className="atmos-pill">
                Open Full Workspace
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <article className="atmos-card p-5 sm:p-6 lg:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="atmos-card-soft atmos-ink inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold">
                    <Thermometer className="h-3.5 w-3.5" aria-hidden="true" />
                    Meteorology
                  </span>
                  <span className="atmos-muted font-mono text-[11px] font-semibold">
                    15-min · 24h · 10-Day
                  </span>
                </div>
                <h3 className="atmos-ink mt-3 text-base font-extrabold">
                  RealFeel, Shade, Washout Cast &amp; 10-Day Outlook
                </h3>
                <p className="atmos-muted mt-1.5 text-xs leading-relaxed sm:text-sm">
                  RealFeel vs. Shade temps, 2h rain washout, and 10-day outlooks.
                </p>
              </article>

              <article className="atmos-card p-5 sm:p-6 lg:col-span-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="atmos-card-soft atmos-ink inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold">
                    <Wind className="h-3.5 w-3.5" aria-hidden="true" />
                    Ventilation &amp; Inversion
                  </span>
                  <span className="atmos-muted font-mono text-[11px] font-semibold">
                    24h Hourly · Cards &amp; Table
                  </span>
                </div>
                <h3 className="atmos-ink mt-3 text-base font-extrabold">
                  24h Inversion Tracking &amp; Safe Airing Windows
                </h3>
                <p className="atmos-muted mt-1.5 text-xs leading-relaxed sm:text-sm">
                  Boundary-layer height, temp/wind/humidity toggle, and mask advice.
                </p>
              </article>

              <article className="atmos-card p-5 sm:p-6 lg:col-span-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="atmos-card-soft atmos-ink inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold">
                    <HeartPulse className="h-3.5 w-3.5" aria-hidden="true" />
                    Health Risk Matrix
                  </span>
                  <span className="atmos-muted font-mono text-[11px] font-semibold">
                    8 Live Indices
                  </span>
                </div>
                <h3 className="atmos-ink mt-3 text-base font-extrabold">
                  Respiratory, Allergen &amp; Activity Suitability
                </h3>
                <p className="atmos-muted mt-1.5 text-xs leading-relaxed sm:text-sm">
                  Asthma, sinus, dust, running, cycling, and pollen risk scores.
                </p>
              </article>

              <article className="atmos-card p-5 sm:p-6 lg:col-span-7">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="atmos-card-soft atmos-ink inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Gemini &amp; EPA Physics
                  </span>
                  <span className="atmos-muted font-mono text-[11px] font-semibold">
                    ⌘K Quick Command + SQLite
                  </span>
                </div>
                <h3 className="atmos-ink mt-3 text-base font-extrabold">
                  Structured Household Routines, Simulator &amp; Grounded Copilot
                </h3>
                <p className="atmos-muted mt-1.5 text-xs leading-relaxed sm:text-sm">
                  Gemini routines, HEPA dose simulator, SQLite action log, and ⌘K
                  palette.
                </p>
              </article>
            </div>
          </section>

          {/* 2. Interactive Landing City Quick-Check */}
          <section
            id="quick-check"
            aria-labelledby="quick-check-heading"
            className="atmos-card p-5 sm:p-6"
          >
            <div className="atmos-divider flex flex-wrap items-start justify-between gap-3 border-b pb-4">
              <div>
                <h2
                  id="quick-check-heading"
                  className="atmos-ink flex items-center gap-2 text-lg font-extrabold sm:text-xl"
                >
                  <MapPin className="h-5 w-5 shrink-0" aria-hidden="true" />
                  Live City Smog &amp; Weather Quick-Check
                </h2>
                <p className="atmos-muted mt-1 text-xs sm:text-sm">
                  Pick a station or search any city worldwide.
                </p>
              </div>

              <div
                role="group"
                aria-label="Quick-check AQI Standard"
                className="atmos-pill-track max-w-full flex-wrap"
              >
                <button
                  type="button"
                  aria-pressed={standard === "US_EPA"}
                  onClick={() => handleStandardChange("US_EPA")}
                  className="atmos-pill"
                >
                  US EPA 2024
                </button>
                <button
                  type="button"
                  aria-pressed={standard === "INDIA_CPCB"}
                  onClick={() => handleStandardChange("INDIA_CPCB")}
                  className="atmos-pill"
                >
                  India CPCB NAQI
                </button>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div
                role="group"
                aria-label="Featured cities quick-check"
                className="flex flex-wrap items-center gap-2"
              >
                {APP_CONFIG.quickCities.map((city) => {
                  const isSelected =
                    report?.city.trim().toLowerCase() === city.toLowerCase();
                  return (
                    <button
                      key={city}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => handleQuickChip(city)}
                      className="atmos-pill"
                    >
                      {city}
                    </button>
                  );
                })}
              </div>

              <form
                role="search"
                aria-label="Quick-check city search"
                onSubmit={handleQuickCitySubmit}
                className="flex flex-wrap items-center gap-2"
              >
                <label htmlFor={quickSearchId} className="sr-only">
                  Search city for quick air quality preview
                </label>
                <div className="relative min-w-[160px] flex-1">
                  <Search
                    className="atmos-muted pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    id={quickSearchId}
                    type="search"
                    value={cityQuery}
                    onChange={(e) => setCityQuery(e.target.value)}
                    placeholder="Enter city (e.g. Tokyo, Paris)"
                    className="atmos-input w-full rounded-full py-2 pr-3.5 pl-9 text-sm font-medium"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isLoadingCity}
                  className="atmos-primary-btn px-4 py-2 text-sm disabled:opacity-60"
                >
                  <Wind className="h-4 w-4" aria-hidden="true" />
                  {isLoadingCity ? "Checking..." : "Check City"}
                </button>
              </form>
            </div>

            {cityError && (
              <div
                role="alert"
                className="atmos-hc-alert mt-4 flex items-center gap-2 rounded-2xl border border-rose-300/60 bg-rose-950/90 px-4 py-2.5 text-sm font-semibold text-white"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{cityError}</span>
              </div>
            )}

            {report && aqiMeta && inversionMeta && weatherBadge && (
              <div className="mt-5 grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-4">
                <div className="atmos-card-soft p-4">
                  <span className="atmos-muted text-xs font-bold uppercase tracking-wide">
                    Live AQI · {report.city}
                  </span>
                  <div className="mt-1.5 flex items-baseline gap-2.5">
                    <span className="atmos-display-num atmos-ink text-3xl font-semibold">
                      {report.aqi}
                    </span>
                    <span className="atmos-ink text-sm font-extrabold">
                      {report.category}
                    </span>
                  </div>
                  <p className="atmos-muted mt-1 text-xs">
                    PM2.5 {formatNumber(report.pollutants.pm25, 1)} µg/m³ ·{" "}
                    {formatNumber(
                      report.pollutants.pm25 / WHO_PM25_24H_GUIDELINE,
                      1,
                    )}
                    x WHO
                  </p>
                </div>

                <div className="atmos-card-soft p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="atmos-muted flex items-center gap-1 text-xs font-bold uppercase tracking-wide">
                      <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
                      Weather
                    </span>
                    <span className="vg-badge atmos-hc-solid atmos-ink rounded-full border border-white/25 bg-white/15 px-2.5 py-0.5 text-[10px] font-bold">
                      {weatherBadge.label}
                    </span>
                  </div>
                  <div className="atmos-display-num atmos-ink mt-1.5 flex items-center gap-2 text-2xl font-semibold">
                    <Thermometer className="h-4 w-4" aria-hidden="true" />
                    {formatNumber(report.weather.temperatureC, 1)}°C
                  </div>
                  <p className="atmos-muted mt-1 flex items-center gap-1.5 text-xs">
                    <Compass className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    {report.weather.conditionText} ·{" "}
                    {formatNumber(report.weather.windSpeedKmh, 1)} km/h{" "}
                    {report.weather.windCompass} · RH{" "}
                    {Math.round(report.weather.humidityPct)}%
                  </p>
                </div>

                <div className="atmos-card-soft p-4">
                  <span className="atmos-muted flex items-center gap-1 text-xs font-bold uppercase tracking-wide">
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    Thermal Inversion
                  </span>
                  <div className="atmos-ink mt-1.5 text-base font-extrabold">
                    {inversionMeta.label}
                  </div>
                  <p className="atmos-muted mt-1 text-xs leading-relaxed">
                    {report.inversionReason}
                  </p>
                </div>

                <div className="atmos-card-soft flex flex-col justify-between p-4">
                  <div>
                    <span className="atmos-muted text-xs font-bold uppercase tracking-wide">
                      Cleanest Window
                    </span>
                    <div className="atmos-ink mt-1 font-mono text-sm font-extrabold">
                      {report.bestVentilationWindow}
                    </div>
                  </div>
                  <Link
                    href={`/dashboard?city=${encodeURIComponent(report.city)}&standard=${standard}`}
                    className="atmos-primary-btn mt-3 px-3.5 py-2 text-xs"
                  >
                    Open {report.city} in Workspace
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            )}
          </section>

          {/* 3. Interactive Indoor vs. Outdoor Exposure Lab */}
          <section
            id="exposure-teaser"
            aria-labelledby="exposure-teaser-heading"
            className="atmos-card p-5 sm:p-6"
          >
            <div className="atmos-divider border-b pb-4">
              <h2
                id="exposure-teaser-heading"
                className="atmos-ink flex items-center gap-2 text-lg font-extrabold sm:text-xl"
              >
                <Sliders className="h-5 w-5 shrink-0" aria-hidden="true" />
                Interactive Indoor vs. Outdoor Exposure Lab
              </h2>
              <p className="atmos-muted mt-1 text-xs sm:text-sm">
                Preview 24h inhaled PM2.5 dose reduction across home protection
                tiers.
              </p>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-5">
                <div className="atmos-card-soft p-4">
                  <div className="atmos-ink flex items-center justify-between text-xs font-bold sm:text-sm">
                    <label htmlFor={teaserSliderId}>Ambient Outdoor PM2.5</label>
                    <span className="font-mono text-base font-black">
                      {teaserPm25} µg/m³
                    </span>
                  </div>
                  <input
                    id={teaserSliderId}
                    type="range"
                    min={15}
                    max={350}
                    step={5}
                    value={teaserPm25}
                    onChange={(e) => {
                      setTeaserUserEdited(true);
                      setTeaserPm25(Number(e.target.value));
                    }}
                    className={
                      highContrast
                        ? "mt-3 w-full accent-black"
                        : "mt-3 w-full accent-sky-300"
                    }
                  />
                  <div className="atmos-muted mt-1.5 flex justify-between font-mono text-[11px]">
                    <span>15 µg/m³ (WHO 24h)</span>
                    <span>150 µg/m³</span>
                    <span>350 µg/m³ (Severe)</span>
                  </div>
                </div>

                <div className="atmos-card-soft p-4">
                  <span className="atmos-muted block text-xs font-bold uppercase tracking-wider">
                    Home &amp; Mask Protection Stack
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="Exposure protection stack level"
                    className="mt-2.5 grid grid-cols-2 gap-2"
                  >
                    {EXPOSURE_TIERS.map((tier) => {
                      const isSelected = tier.id === teaserTierId;
                      return (
                        <button
                          key={tier.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          onClick={() => setTeaserTierId(tier.id)}
                          className={`rounded-2xl border p-2.5 text-left text-xs font-bold transition ${
                            isSelected
                              ? "border-white bg-white text-slate-950 shadow-sm"
                              : "atmos-card-soft atmos-ink hover:bg-white/20"
                          }`}
                        >
                          {tier.label}
                        </button>
                      );
                    })}
                  </div>
                  {exposurePreview.tier && (
                    <p className="atmos-muted mt-2.5 text-xs font-medium leading-relaxed">
                      {exposurePreview.tier.summary}
                    </p>
                  )}
                </div>
              </div>

              <div className="atmos-card-soft flex flex-col justify-between p-5 lg:col-span-7">
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="atmos-ink text-sm font-extrabold sm:text-base">
                      24-Hour Exposure Comparison (Asthma / Sensitive)
                    </h3>
                    <span className="vg-badge atmos-hc-solid rounded-full border border-emerald-300/45 bg-emerald-950/60 px-3 py-1 font-mono text-xs font-extrabold text-white">
                      -{exposurePreview.reductionPct}% Inhaled Dose
                    </span>
                  </div>

                  {/* Comparison Bars */}
                  <div className="space-y-3 text-xs font-bold">
                    <div>
                      <div className="atmos-ink flex justify-between">
                        <span>Outdoor Ambient PM2.5</span>
                        <span className="font-mono">
                          {formatNumber(exposurePreview.outdoorPm25, 0)} µg/m³
                        </span>
                      </div>
                      <div
                        className={`mt-1.5 h-2.5 w-full overflow-hidden rounded-full ${
                          highContrast ? "border border-black bg-white" : "bg-white/15"
                        }`}
                      >
                        <div
                          className={`h-full rounded-full ${
                            highContrast ? "bg-black" : "bg-rose-400"
                          }`}
                          style={{
                            width: `${Math.min(100, Math.max(8, (exposurePreview.outdoorPm25 / 350) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="atmos-ink flex justify-between">
                        <span>Unfiltered Indoor PM2.5</span>
                        <span className="font-mono">
                          {formatNumber(exposurePreview.indoorBaseline, 1)} µg/m³
                        </span>
                      </div>
                      <div
                        className={`mt-1.5 h-2.5 w-full overflow-hidden rounded-full ${
                          highContrast ? "border border-black bg-white" : "bg-white/15"
                        }`}
                      >
                        <div
                          className={`h-full rounded-full ${
                            highContrast ? "bg-slate-700" : "bg-amber-300"
                          }`}
                          style={{
                            width: `${Math.min(100, Math.max(6, (exposurePreview.indoorBaseline / 350) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="atmos-ink flex justify-between">
                        <span>
                          Protected Indoor PM2.5 ({exposurePreview.tier?.label})
                        </span>
                        <span className="font-mono">
                          {formatNumber(exposurePreview.indoorMitigated, 1)} µg/m³
                        </span>
                      </div>
                      <div
                        className={`mt-1.5 h-2.5 w-full overflow-hidden rounded-full ${
                          highContrast ? "border border-black bg-white" : "bg-white/15"
                        }`}
                      >
                        <div
                          className={`h-full rounded-full transition-all ${
                            highContrast ? "bg-emerald-900" : "bg-emerald-300"
                          }`}
                          style={{
                            width: `${Math.min(100, Math.max(4, (exposurePreview.indoorMitigated / 350) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="atmos-card-soft p-3.5">
                      <span className="atmos-muted text-[11px] font-bold uppercase tracking-wide">
                        PM2.5 Dose Avoided
                      </span>
                      <div className="atmos-display-num atmos-ink mt-1 text-xl font-bold sm:text-2xl">
                        {formatNumber(exposurePreview.doseSaved, 0)} µg/day
                      </div>
                    </div>
                    <div className="atmos-card-soft p-3.5">
                      <span className="atmos-muted text-[11px] font-bold uppercase tracking-wide">
                        Cigarette Equiv. Avoided
                      </span>
                      <div className="atmos-display-num atmos-ink mt-1 text-xl font-bold sm:text-2xl">
                        {formatNumber(exposurePreview.cigsAvoided, 1)} cigs/day
                      </div>
                    </div>
                  </div>
                </div>

                <p className="atmos-muted mt-4 text-xs leading-relaxed">
                  {CIGARETTE_EQUIVALENT_CAVEAT}
                </p>
              </div>
            </div>
          </section>

          {/* 4. 3-Step Interactive Solution Showcase */}
          <section
            id="solution-showcase"
            aria-labelledby="solution-showcase-heading"
            className="atmos-card p-5 sm:p-6"
          >
            <div className="atmos-divider border-b pb-4">
              <h2
                id="solution-showcase-heading"
                className="atmos-ink flex items-center gap-2 text-lg font-extrabold sm:text-xl"
              >
                <Activity className="h-5 w-5 shrink-0" aria-hidden="true" />
                3-Step Atmospheric Civic Architecture
              </h2>
              <p className="atmos-muted mt-1 text-xs sm:text-sm">
                How live meteorology, Gemini AI, and exposure science work together.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="VayuGuard solution steps"
              className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3"
            >
              {SHOWCASE_STEPS.map((step, idx) => {
                const isSelected = idx === activeStepIndex;
                return (
                  <button
                    key={step.id}
                    id={`showcase-tab-${step.id}`}
                    role="tab"
                    type="button"
                    aria-selected={isSelected}
                    aria-controls={`showcase-panel-${step.id}`}
                    onClick={() => setActiveStepIndex(idx)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      isSelected
                        ? "border-white bg-white text-slate-950 shadow-sm"
                        : "atmos-card-soft atmos-ink hover:bg-white/20"
                    }`}
                  >
                    <div
                      className={`font-mono text-xs font-extrabold ${
                        isSelected ? "opacity-80" : "atmos-muted"
                      }`}
                    >
                      STEP {step.stepNumber}
                    </div>
                    <div className="mt-1 text-base font-extrabold">{step.title}</div>
                  </button>
                );
              })}
            </div>

            {activeStep && (
              <div
                id={`showcase-panel-${activeStep.id}`}
                role="tabpanel"
                aria-labelledby={`showcase-tab-${activeStep.id}`}
                className="atmos-card-soft mt-4 p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="atmos-ink text-base font-extrabold sm:text-lg">
                    {activeStep.title}
                  </h3>
                  <span className="vg-badge atmos-hc-solid atmos-ink inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/15 px-3 py-1 text-xs font-bold">
                    <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                    {activeStep.badge}
                  </span>
                </div>
                <p className="atmos-muted mt-2 text-sm font-medium sm:text-base">
                  {activeStep.subtitle}
                </p>
                <ul className="atmos-ink mt-3 space-y-2 text-sm">
                  {activeStep.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          highContrast ? "" : "text-emerald-300"
                        }`}
                        aria-hidden="true"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* 5. Google Sign-In & Guided Onboarding Card */}
          <section
            id="onboarding"
            aria-labelledby="onboarding-heading"
            className="atmos-card p-5 sm:p-6"
          >
            <div className="atmos-divider mb-4 border-b pb-4">
              <h2
                id="onboarding-heading"
                className="atmos-ink flex items-center gap-2 text-lg font-extrabold sm:text-xl"
              >
                <Shield className="h-5 w-5 shrink-0" aria-hidden="true" />
                Google Sign-In &amp; Guided Family Onboarding
              </h2>
              <p className="atmos-muted mt-1 text-xs sm:text-sm">
                Sign in with Google or Demo Family, or enter directly as a Guest.
              </p>
            </div>

            <AuthOnboardingPanel
              session={session}
              isLoadingSession={isLoadingSession}
              redirectTo="/dashboard"
              showGuestWorkspaceCta
              onSignedIn={handleSignedIn}
              onSignedOut={() => {
                setSession((prev) => ({
                  authenticated: false,
                  user: null,
                  googleOAuthConfigured: prev?.googleOAuthConfigured ?? false,
                }));
              }}
            />
          </section>
        </div>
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

      <footer className="atmos-glass-bar mt-4 border-t py-6">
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
