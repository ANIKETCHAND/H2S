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
  CloudRain,
  Compass,
  Contrast,
  Cpu,
  Eye,
  HeartPulse,
  Layers,
  LogIn,
  LogOut,
  MapPin,
  Radar,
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
  id: "radar" | "gemini" | "tracker";
  stepNumber: string;
  title: string;
  subtitle: string;
  highlights: readonly string[];
  badge: string;
}> = [
  {
    id: "radar",
    stepNumber: "01",
    title: "Live Inversion, Radar & 10-Day Meteorology",
    subtitle:
      "Fuses live PM2.5/PM10/NO2/SO2/CO/O3 with RealFeel, Shade, boundary-layer height (BLH), 15-min washout cast, and RainViewer + Open-Meteo multi-layer radar.",
    highlights: [
      "Detects shallow nocturnal thermal inversions before morning rush-hour peaks",
      "Pinpoints exact 3-hour clean-air ventilation windows across 24h & 10-day outlooks",
      "Multi-layer RainViewer Precipitation, Clouds, Temperature & Wind-Plume Explorer",
    ],
    badge: "Google Weather + Open-Meteo + RainViewer",
  },
  {
    id: "gemini",
    stepNumber: "02",
    title: "Gemini Personalized Plan & Prompt Inspector",
    subtitle:
      "Synthesizes structured daily routines, $0–$65 DIY indoor air quality hacks, and clean swaps tailored to children, seniors, asthma/COPD, stoves, and commutes.",
    highlights: [
      "Strict Zod JSON schema enforcement with transparent Prompt Telemetry drawer",
      "One-click Mark Done & Log Impact + Test in Simulator directly on every step",
      "Deterministic grounded fallback guarantees resilience without live API keys",
    ],
    badge: "Gemini Structured JSON + Zero-Key Fallback",
  },
  {
    id: "tracker",
    stepNumber: "03",
    title: "Quantified Family & Community Action Tracker",
    subtitle:
      "Models EPA Exposure Factors Handbook inhaled µg dose, DEFRA/EPA emissions, Berkeley Earth cigarette-equivalents, and 100-home neighborhood scaling.",
    highlights: [
      "Per-member daily inhalation dose breakdown for vulnerable household groups",
      "3 one-click scenario presets plus persistent SQLite/LibSQL action tracking",
      "Copy-ready neighborhood RWA & school smog bulletins in one click",
    ],
    badge: "EPA Dose Math + SQLite Persistence",
  },
];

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

  const washoutSummary = useMemo(() => {
    const steps = report?.minuteCast ?? [];
    if (steps.length === 0) {
      return "2h Washout Cast: Steady dry boundary layer";
    }
    const wetStep = steps.find((step) => step.precipMm > 0);
    if (!wetStep) {
      return "2h Washout: Dry next 2h · Rely on indoor filtration";
    }
    const peakMm = Math.max(...steps.map((s) => s.precipMm));
    return `2h Washout: ${wetStep.summary} (up to ${formatNumber(peakMm, 1)} mm)`;
  }, [report?.minuteCast]);

  const aqiMeta = report
    ? getAqiVisualMeta(report.aqi, report.standard, report.category)
    : null;
  const inversionMeta = report ? getInversionMeta(report.inversionRisk) : null;
  const weatherBadge = report
    ? getWeatherSourceBadge(report.weather.weatherSource)
    : null;
  const currentBlh = report?.hourlyForecast[0]?.boundaryLayerHeightM;
  const activeStep = SHOWCASE_STEPS[activeStepIndex] ?? SHOWCASE_STEPS[0];

  return (
    <div
      data-contrast={highContrast ? "high" : "standard"}
      data-senior={seniorMode ? "true" : "false"}
      className="vg-root vg-command-bg min-h-screen text-slate-900"
    >
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Skiper-UI Frosted Glass Header Navigation */}
      <header className="vg-card vg-glass-bar sticky top-0 z-30 border-b border-slate-300 shadow-xs">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B4F9C] text-white shadow-xs">
              <BrandMark size={24} />
            </div>
            <div>
              <span className="block text-lg font-extrabold tracking-tight text-slate-900 sm:text-xl">
                VayuGuard
              </span>
              <span className="vg-muted-text block text-xs font-medium text-slate-700">
                Atmospheric Civic Command
              </span>
            </div>
          </div>

          <nav
            aria-label="Landing navigation"
            className="flex flex-wrap items-center gap-1.5 text-xs font-bold sm:text-sm"
          >
            <div className="vg-pill-track hidden md:inline-flex">
              <a href="#quick-check" className="vg-pill-item">
                Quick Check
              </a>
              <a href="#exposure-teaser" className="vg-pill-item">
                Exposure Lab
              </a>
              <a href="#solution-showcase" className="vg-pill-item">
                How It Works
              </a>
            </div>
            <Link
              href="/dashboard"
              className="vg-primary-btn inline-flex items-center gap-1.5 rounded-full bg-[#0B4F9C] px-3.5 py-1.5 text-white transition hover:bg-[#083D7A]"
            >
              Live Workspace
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            {session?.authenticated && session.user ? (
              <div className="flex items-center gap-1.5">
                <span className="vg-badge inline-flex items-center gap-1 rounded-full border border-emerald-700 bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-950">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {session.user.name}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="vg-secondary-btn inline-flex items-center gap-1 rounded-full border border-slate-400 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 hover:bg-slate-100"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-full border border-[#0B4F9C] bg-blue-50 px-3 py-1 text-xs font-bold text-[#0B4F9C] hover:bg-blue-100"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                Sign In
              </button>
            )}

            <button
              type="button"
              aria-pressed={highContrast}
              onClick={toggleHighContrast}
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
              onClick={toggleSeniorMode}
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
      </header>

      <main
        id="main-content"
        className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 lg:px-8"
      >
        {/* 1. Atmospheric Civic Hero + Subtle SVG Dispersion Rings + Multi-Metric Telemetry Preview */}
        <section
          aria-labelledby="landing-hero-heading"
          className="vg-card vg-hero-glow relative overflow-hidden rounded-3xl border border-slate-300 bg-white p-6 shadow-sm sm:p-8 lg:p-10"
        >
          {/* Decorative GPU-composited atmospheric dispersion rings (hidden in High-Contrast) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 600 600"
            className="vg-hero-decorative pointer-events-none absolute -top-24 -right-24 h-[420px] w-[420px] text-[#0B4F9C]/10"
          >
            <circle cx="300" cy="300" r="95" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="6 6" />
            <circle cx="300" cy="300" r="165" fill="none" stroke="currentColor" strokeWidth="1.2" />
            <circle cx="300" cy="300" r="235" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="10 8" />
          </svg>

          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <div className="vg-badge inline-flex flex-wrap items-center gap-2 rounded-full border border-blue-700 bg-blue-50 px-3 py-1 text-xs font-extrabold text-blue-950">
                <Sparkles className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
                VayuGuard Civic Command · WHO 2021 · US EPA 2024 · India CPCB NAQI
              </div>

              <h1
                id="landing-hero-heading"
                className="mt-4 text-3xl font-black tracking-tight text-slate-900 sm:text-4xl lg:text-5xl"
              >
                Defend Your Family From Winter Smog &amp; Thermal Inversions
              </h1>

              <p className="vg-muted-text mt-4 max-w-2xl text-base font-medium leading-relaxed text-slate-700 sm:text-lg">
                AccuWeather-grade RealFeel meteorology, multi-layer RainViewer radar,
                boundary-layer inversion tracking, 8 health &amp; activity risk indices,
                and Gemini-powered routines grounded in EPA exposure physics.
              </p>

              {seniorMode && (
                <div className="mt-4 rounded-xl border-2 border-[#0B4F9C] bg-blue-50 p-4 text-base font-semibold text-slate-900">
                  Plain-Language Guide: Check your city&apos;s air quality below, see
                  when it is safe to open windows, and open the Live Workspace for your
                  family&apos;s step-by-step clean-air plan.
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  href="/dashboard"
                  className="vg-primary-btn inline-flex items-center gap-2 rounded-xl bg-[#0B4F9C] px-5 py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#083D7A] sm:text-base"
                >
                  Launch Live Workspace (Guest)
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>

                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="vg-secondary-btn inline-flex items-center gap-2 rounded-xl border-2 border-slate-400 bg-white px-5 py-3 text-sm font-extrabold text-slate-900 transition hover:border-[#0B4F9C] hover:bg-blue-50 sm:text-base"
                >
                  <ShieldCheck className="h-4 w-4 text-[#0B4F9C]" aria-hidden="true" />
                  {session?.authenticated ? "Account Connected" : "Continue with Google / Demo"}
                </button>
              </div>
            </div>

            {/* Right: Live Multi-Metric Hero Telemetry Preview Card */}
            <div className="lg:col-span-5">
              <div className="vg-terminal relative rounded-2xl border border-slate-700 bg-slate-950 p-5 text-slate-100 shadow-xl">
                <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="vg-animate-plume inline-block h-3 w-3 rounded-full bg-emerald-400"
                    />
                    <span className="font-mono text-xs font-bold uppercase tracking-wider text-slate-200">
                      Live Atmospheric Preview
                    </span>
                  </div>
                  <span className="rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 font-mono text-[11px] font-bold text-blue-200">
                    {report ? `${report.city}` : "Connecting..."}
                  </span>
                </div>

                {report && aqiMeta && inversionMeta ? (
                  <div className="mt-4 space-y-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <span className="block text-xs font-semibold text-slate-300">
                          {aqiMeta.standardLabel} · {report.weather.conditionText}
                        </span>
                        <div className="flex items-baseline gap-2">
                          <span className="font-mono text-4xl font-black text-white">
                            {report.aqi}
                          </span>
                          <span className="text-sm font-extrabold text-amber-300">
                            {report.category}
                          </span>
                        </div>
                      </div>
                      <div className="text-right font-mono text-xs text-slate-200">
                        <div>PM2.5: {formatNumber(report.pollutants.pm25, 1)} µg/m³</div>
                        <div>
                          {formatNumber(
                            report.pollutants.pm25 / WHO_PM25_24H_GUIDELINE,
                            1,
                          )}
                          x WHO 24h limit
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                      <div className="rounded-lg border border-slate-800 bg-slate-900 p-2.5">
                        <span className="block text-[11px] text-slate-300">RealFeel</span>
                        <span className="mt-0.5 block font-mono font-bold text-white">
                          {formatNumber(report.weather.feelsLikeC, 0)}°C
                        </span>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-900 p-2.5">
                        <span className="block text-[11px] text-slate-300">Shade</span>
                        <span className="mt-0.5 block font-mono font-bold text-white">
                          {formatNumber(
                            report.weather.feelsLikeShadeC ?? report.weather.feelsLikeC,
                            0,
                          )}
                          °C
                        </span>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-900 p-2.5">
                        <span className="block text-[11px] text-slate-300">Wind / Gust</span>
                        <span className="mt-0.5 block font-mono font-bold text-white">
                          {formatNumber(report.weather.windSpeedKmh, 0)}
                          {typeof report.weather.windGustsKmh === "number"
                            ? `/${Math.round(report.weather.windGustsKmh)}`
                            : ""}{" "}
                          {report.weather.windCompass}
                        </span>
                      </div>
                      <div className="rounded-lg border border-slate-800 bg-slate-900 p-2.5">
                        <span className="block text-[11px] text-slate-300">
                          {typeof report.pollutants.dust === "number" ? "Dust / BLH" : "BLH"}
                        </span>
                        <span className="mt-0.5 block font-mono font-bold text-white">
                          {typeof report.pollutants.dust === "number"
                            ? `${Math.round(report.pollutants.dust)} µg`
                            : typeof currentBlh === "number"
                              ? `${Math.round(currentBlh)} m`
                              : "Est."}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-lg border border-slate-800 bg-slate-900 p-3 text-xs space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-sky-200">
                        <CloudRain className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{washoutSummary}</span>
                      </div>
                      <div className="font-bold text-blue-200">
                        Inversion: {inversionMeta.label}
                      </div>
                      <div className="font-mono text-emerald-300">
                        Window: {report.bestVentilationWindow}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="mt-4 text-sm text-slate-300" aria-live="polite">
                    Fetching live atmospheric metrics...
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 1b. 21st.dev Bento Feature Showcase */}
        <section aria-labelledby="bento-features-heading" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2
                id="bento-features-heading"
                className="text-lg font-extrabold text-slate-900 sm:text-xl"
              >
                Full-Stack Atmospheric &amp; Family Protection Suite
              </h2>
              <p className="vg-muted-text text-xs text-slate-700 sm:text-sm">
                Four integrated command pillars built for transparent air-quality action.
              </p>
            </div>
            <Link
              href="/dashboard"
              className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-bold text-slate-900 hover:border-[#0B4F9C] hover:text-[#0B4F9C]"
            >
              Open Full Workspace
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <article className="vg-card vg-bento-card rounded-2xl border border-slate-300 bg-white p-5 shadow-xs lg:col-span-6">
              <div className="flex items-center justify-between gap-2">
                <span className="vg-badge inline-flex items-center gap-1.5 rounded-full border border-blue-700 bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-950">
                  <Thermometer className="h-3.5 w-3.5" aria-hidden="true" />
                  AccuWeather-Grade Meteorology
                </span>
                <span className="vg-muted-text font-mono text-[11px] font-bold text-slate-700">
                  15-min · 24h · 10-Day
                </span>
              </div>
              <h3 className="mt-3 text-base font-extrabold text-slate-900">
                RealFeel, Shade, Washout Cast &amp; 10-Day Outlook
              </h3>
              <p className="vg-muted-text mt-1 text-xs leading-relaxed text-slate-700 sm:text-sm">
                Inspect RealFeel vs. Shade temperatures, indoor comfort humidity (@ 21°C),
                barometric pressure tendency, cloud ceiling, 2-hour washout cast, Morning /
                Afternoon / Evening / Overnight split, and Days 1–5 AQ + 10-day forecasts.
              </p>
            </article>

            <article className="vg-card vg-bento-card rounded-2xl border border-slate-300 bg-white p-5 shadow-xs lg:col-span-6">
              <div className="flex items-center justify-between gap-2">
                <span className="vg-badge inline-flex items-center gap-1.5 rounded-full border border-teal-700 bg-teal-50 px-2.5 py-0.5 text-xs font-bold text-teal-950">
                  <Radar className="h-3.5 w-3.5" aria-hidden="true" />
                  Multi-Layer Radar
                </span>
                <span className="vg-muted-text font-mono text-[11px] font-bold text-slate-700">
                  RainViewer + Open-Meteo
                </span>
              </div>
              <h3 className="mt-3 text-base font-extrabold text-slate-900">
                Precipitation Radar, Wind Vectors, Clouds &amp; Thermal Grid
              </h3>
              <p className="vg-muted-text mt-1 text-xs leading-relaxed text-slate-700 sm:text-sm">
                Toggle RainViewer past precipitation radar tiles, PM2.5 plume dispersion,
                cloud cover, surface temperature, and directional wind vectors with a live
                Play/Pause timeline scrubber and click-anywhere coordinate sampling.
              </p>
            </article>

            <article className="vg-card vg-bento-card rounded-2xl border border-slate-300 bg-white p-5 shadow-xs lg:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <span className="vg-badge inline-flex items-center gap-1.5 rounded-full border border-amber-700 bg-amber-50 px-2.5 py-0.5 text-xs font-bold text-amber-950">
                  <HeartPulse className="h-3.5 w-3.5" aria-hidden="true" />
                  Health Risk Matrix
                </span>
                <span className="vg-muted-text font-mono text-[11px] font-bold text-slate-700">
                  8 Live Indices
                </span>
              </div>
              <h3 className="mt-3 text-base font-extrabold text-slate-900">
                Respiratory, Allergen &amp; Activity Suitability
              </h3>
              <p className="vg-muted-text mt-1 text-xs leading-relaxed text-slate-700 sm:text-sm">
                Deterministic scoring for Asthma &amp; Airway, Sinus Pressure, Dust &amp;
                Dander, Outdoor Running, Cycling, Driving Visibility, Window Airing, and
                honest EU-domain CAMS Pollen telemetry.
              </p>
            </article>

            <article className="vg-card vg-bento-card rounded-2xl border border-slate-300 bg-white p-5 shadow-xs lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <span className="vg-badge inline-flex items-center gap-1.5 rounded-full border border-emerald-700 bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-950">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Gemini Personalized Plans &amp; EPA Math
                </span>
                <span className="vg-muted-text font-mono text-[11px] font-bold text-slate-700">
                  ⌘K Quick Command + SQLite
                </span>
              </div>
              <h3 className="mt-3 text-base font-extrabold text-slate-900">
                Structured Household Routines, Simulator &amp; Grounded Copilot
              </h3>
              <p className="vg-muted-text mt-1 text-xs leading-relaxed text-slate-700 sm:text-sm">
                Configure family sensitivity groups, test HEPA or DIY Corsi-Rosenthal
                mitigation in the Direct Impact Simulator, log verified µg dose savings to
                SQLite, and navigate effortlessly via the ⌘K Command Palette.
              </p>
            </article>
          </div>
        </section>

        {/* 2. Interactive Landing City Quick-Check */}
        <section
          id="quick-check"
          aria-labelledby="quick-check-heading"
          className="vg-card vg-bento-card rounded-2xl border border-slate-300 bg-white p-5 shadow-xs sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h2
                id="quick-check-heading"
                className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:text-xl"
              >
                <MapPin className="h-5 w-5 text-[#0B4F9C]" aria-hidden="true" />
                Live City Smog &amp; Weather Quick-Check
              </h2>
              <p className="vg-muted-text mt-1 text-xs text-slate-700 sm:text-sm">
                Click a featured city or search any global location to inspect live AQI,
                Weather, and Thermal Inversion risk right here.
              </p>
            </div>

            <div
              role="group"
              aria-label="Quick-check AQI Standard"
              className="vg-pill-track"
            >
              <button
                type="button"
                aria-pressed={standard === "US_EPA"}
                onClick={() => handleStandardChange("US_EPA")}
                className="vg-pill-item"
              >
                US EPA 2024
              </button>
              <button
                type="button"
                aria-pressed={standard === "INDIA_CPCB"}
                onClick={() => handleStandardChange("INDIA_CPCB")}
                className="vg-pill-item"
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
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition sm:text-sm ${
                      isSelected
                        ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                        : "border-slate-300 bg-slate-50 text-slate-900 hover:bg-blue-50"
                    }`}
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
              <div className="relative min-w-[220px] flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-600"
                  aria-hidden="true"
                />
                <input
                  id={quickSearchId}
                  type="search"
                  value={cityQuery}
                  onChange={(e) => setCityQuery(e.target.value)}
                  placeholder="Enter city (e.g. Tokyo, Paris)"
                  className="w-full rounded-xl border border-slate-400 bg-white py-2 pr-3 pl-9 text-sm font-medium text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={isLoadingCity}
                className="vg-primary-btn inline-flex items-center gap-1.5 rounded-xl bg-[#0B4F9C] px-4 py-2 text-sm font-bold text-white transition hover:bg-[#083D7A] disabled:opacity-60"
              >
                <Wind className="h-4 w-4" aria-hidden="true" />
                {isLoadingCity ? "Checking..." : "Check City"}
              </button>
            </form>
          </div>

          {cityError && (
            <div
              role="alert"
              className="mt-4 flex items-center gap-2 rounded-xl border-2 border-red-700 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-950"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{cityError}</span>
            </div>
          )}

          {report && aqiMeta && inversionMeta && weatherBadge && (
            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
              <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/80 p-4">
                <span className="vg-muted-text text-xs font-bold uppercase text-slate-700">
                  Live AQI · {report.city}
                </span>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="font-mono text-3xl font-black text-slate-900">
                    {report.aqi}
                  </span>
                  <span className="text-sm font-extrabold text-slate-900">
                    {report.category}
                  </span>
                </div>
                <p className="vg-muted-text mt-1 text-xs text-slate-700">
                  PM2.5 {formatNumber(report.pollutants.pm25, 1)} µg/m³ ·{" "}
                  {formatNumber(report.pollutants.pm25 / WHO_PM25_24H_GUIDELINE, 1)}x WHO
                </p>
              </div>

              <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/80 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="vg-muted-text flex items-center gap-1 text-xs font-bold uppercase text-slate-700">
                    <Cloud className="h-3.5 w-3.5 text-[#0B4F9C]" aria-hidden="true" />
                    Weather
                  </span>
                  <span
                    className={`vg-badge rounded-full border px-2 py-0.5 text-[10px] font-bold ${weatherBadge.classes}`}
                  >
                    {weatherBadge.label}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-2 font-mono text-xl font-black text-slate-900">
                  <Thermometer className="h-4 w-4 text-[#0B4F9C]" aria-hidden="true" />
                  {formatNumber(report.weather.temperatureC, 1)}°C
                </div>
                <p className="vg-muted-text mt-1 flex items-center gap-1.5 text-xs text-slate-700">
                  <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                  {report.weather.conditionText} · {formatNumber(report.weather.windSpeedKmh, 1)} km/h{" "}
                  {report.weather.windCompass} · RH {Math.round(report.weather.humidityPct)}%
                </p>
              </div>

              <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/80 p-4">
                <span className="vg-muted-text flex items-center gap-1 text-xs font-bold uppercase text-slate-700">
                  <Layers className="h-3.5 w-3.5 text-amber-800" aria-hidden="true" />
                  Thermal Inversion
                </span>
                <div className="mt-1.5 text-base font-extrabold text-slate-900">
                  {inversionMeta.label}
                </div>
                <p className="vg-muted-text mt-1 text-xs text-slate-700">
                  {report.inversionReason}
                </p>
              </div>

              <div className="vg-subcard flex flex-col justify-between rounded-xl border border-emerald-700/70 bg-emerald-50/60 p-4">
                <div>
                  <span className="text-xs font-bold uppercase text-emerald-950">
                    Cleanest Window
                  </span>
                  <div className="mt-1 font-mono text-sm font-extrabold text-emerald-950">
                    {report.bestVentilationWindow}
                  </div>
                </div>
                <Link
                  href={`/dashboard?city=${encodeURIComponent(report.city)}&standard=${standard}`}
                  className="vg-primary-btn mt-3 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0B4F9C] px-3 py-2 text-xs font-bold text-white transition hover:bg-[#083D7A]"
                >
                  Open {report.city} in Workspace
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}
        </section>

        {/* 3. Interactive "Indoor vs Outdoor Exposure" Live Teaser Slider */}
        <section
          id="exposure-teaser"
          aria-labelledby="exposure-teaser-heading"
          className="vg-card vg-bento-card rounded-2xl border border-slate-300 bg-white p-5 shadow-xs sm:p-6"
        >
          <div className="border-b border-slate-200 pb-4">
            <h2
              id="exposure-teaser-heading"
              className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:text-xl"
            >
              <Sliders className="h-5 w-5 text-[#0B4F9C]" aria-hidden="true" />
              Interactive Indoor vs. Outdoor Exposure Lab
            </h2>
            <p className="vg-muted-text mt-1 text-xs text-slate-700 sm:text-sm">
              Slide outdoor PM2.5 and switch home protection stacks to preview real EPA
              Exposure Factors Handbook inhaled dose reduction before entering the workspace.
            </p>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/80 p-4">
                <div className="flex items-center justify-between text-xs font-bold text-slate-900 sm:text-sm">
                  <label htmlFor={teaserSliderId}>Ambient Outdoor PM2.5</label>
                  <span className="font-mono text-base font-black text-[#0B4F9C]">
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
                  className="mt-2.5 w-full accent-[#0B4F9C]"
                />
                <div className="vg-muted-text mt-1 flex justify-between font-mono text-[11px] text-slate-700">
                  <span>15 µg/m³ (WHO 24h)</span>
                  <span>150 µg/m³</span>
                  <span>350 µg/m³ (Severe)</span>
                </div>
              </div>

              <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/80 p-4">
                <span className="block text-xs font-bold uppercase tracking-wider text-slate-800">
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
                        className={`rounded-xl border p-2.5 text-left text-xs font-bold transition ${
                          isSelected
                            ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                            : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
                        }`}
                      >
                        {tier.label}
                      </button>
                    );
                  })}
                </div>
                {exposurePreview.tier && (
                  <p className="vg-muted-text mt-2.5 text-xs font-medium text-slate-700">
                    {exposurePreview.tier.summary}
                  </p>
                )}
              </div>
            </div>

            <div className="vg-subcard flex flex-col justify-between rounded-xl border border-slate-300 bg-slate-50/75 p-5 lg:col-span-7">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900 sm:text-base">
                    Estimated 24-Hour Exposure Comparison (Asthma/Sensitive Member)
                  </h3>
                  <span className="vg-badge rounded-full border border-emerald-700 bg-emerald-50 px-3 py-0.5 font-mono text-xs font-extrabold text-emerald-950">
                    -{exposurePreview.reductionPct}% Inhaled Dose
                  </span>
                </div>

                {/* Comparison Bars */}
                <div className="space-y-2.5 text-xs font-bold">
                  <div>
                    <div className="flex justify-between text-slate-800">
                      <span>Outdoor Ambient PM2.5</span>
                      <span className="font-mono">{formatNumber(exposurePreview.outdoorPm25, 0)} µg/m³</span>
                    </div>
                    <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-rose-700"
                        style={{
                          width: `${Math.min(100, Math.max(8, (exposurePreview.outdoorPm25 / 350) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-slate-800">
                      <span>Unfiltered Natural-Window Indoor PM2.5</span>
                      <span className="font-mono">{formatNumber(exposurePreview.indoorBaseline, 1)} µg/m³</span>
                    </div>
                    <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-amber-600"
                        style={{
                          width: `${Math.min(100, Math.max(6, (exposurePreview.indoorBaseline / 350) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-emerald-950">
                      <span>Protected Indoor PM2.5 ({exposurePreview.tier?.label})</span>
                      <span className="font-mono">{formatNumber(exposurePreview.indoorMitigated, 1)} µg/m³</span>
                    </div>
                    <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-emerald-700 transition-all"
                        style={{
                          width: `${Math.min(100, Math.max(4, (exposurePreview.indoorMitigated / 350) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div className="vg-subcard rounded-xl border border-slate-300 bg-white p-3">
                    <span className="vg-muted-text text-[11px] font-bold uppercase text-slate-700">
                      PM2.5 Dose Avoided
                    </span>
                    <div className="mt-1 font-mono text-xl font-black text-slate-900">
                      {formatNumber(exposurePreview.doseSaved, 0)} µg/day
                    </div>
                  </div>
                  <div className="vg-subcard rounded-xl border border-slate-300 bg-white p-3">
                    <span className="vg-muted-text text-[11px] font-bold uppercase text-slate-700">
                      Cigarette Equiv. Avoided
                    </span>
                    <div className="mt-1 font-mono text-xl font-black text-emerald-900">
                      {formatNumber(exposurePreview.cigsAvoided, 1)} cigs/day
                    </div>
                  </div>
                </div>
              </div>

              <p className="vg-muted-text mt-4 text-xs text-slate-700">
                {CIGARETTE_EQUIVALENT_CAVEAT}
              </p>
            </div>
          </div>
        </section>

        {/* 4. 3-Step Interactive Solution Showcase */}
        <section
          id="solution-showcase"
          aria-labelledby="solution-showcase-heading"
          className="vg-card vg-bento-card rounded-2xl border border-slate-300 bg-white p-5 shadow-xs sm:p-6"
        >
          <div className="border-b border-slate-200 pb-4">
            <h2
              id="solution-showcase-heading"
              className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:text-xl"
            >
              <Activity className="h-5 w-5 text-[#0B4F9C]" aria-hidden="true" />
              3-Step Atmospheric Civic Architecture
            </h2>
            <p className="vg-muted-text mt-1 text-xs text-slate-700 sm:text-sm">
              Select each pillar to see how VayuGuard turns raw atmospheric physics and
              Gemini AI into verifiable family protection.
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
                  className={`rounded-xl border-2 p-4 text-left transition ${
                    isSelected
                      ? "border-[#0B4F9C] bg-[#0B4F9C] text-white shadow-xs"
                      : "border-slate-300 bg-slate-50 text-slate-900 hover:border-slate-500 hover:bg-white"
                  }`}
                >
                  <div
                    className={`font-mono text-xs font-extrabold ${
                      isSelected ? "text-blue-100" : "text-slate-700"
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
              className="vg-subcard mt-4 rounded-xl border border-slate-300 bg-slate-50/80 p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-extrabold text-slate-900 sm:text-lg">
                  {activeStep.title}
                </h3>
                <span className="vg-badge inline-flex items-center gap-1 rounded-full border border-blue-700 bg-blue-50 px-3 py-0.5 text-xs font-bold text-blue-900">
                  <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                  {activeStep.badge}
                </span>
              </div>
              <p className="mt-2 text-sm font-medium text-slate-800 sm:text-base">
                {activeStep.subtitle}
              </p>
              <ul className="mt-3 space-y-1.5 text-sm text-slate-900">
                {activeStep.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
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
          className="vg-card vg-bento-card rounded-2xl border border-slate-300 bg-white p-5 shadow-xs sm:p-6"
        >
          <div className="mb-4 border-b border-slate-200 pb-4">
            <h2
              id="onboarding-heading"
              className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:text-xl"
            >
              <Shield className="h-5 w-5 text-[#0B4F9C]" aria-hidden="true" />
              Google Sign-In &amp; Guided Family Onboarding
            </h2>
            <p className="vg-muted-text mt-1 text-xs text-slate-700 sm:text-sm">
              Sign in with Google OAuth 2.0 + PKCE (when configured) or launch a signed
              Demo Family session in one click—or explore immediately as a Guest.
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

      <footer className="vg-card mt-10 border-t border-slate-300 bg-white py-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 text-xs text-slate-700 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <p className="font-semibold text-slate-900">
            VayuGuard · Atmospheric Civic Command for Urban Air Quality &amp; Winter
            Smog Protection
          </p>
          <p className="vg-muted-text">
            Grounded in WHO 2021 AQGs, US EPA May 2024 &amp; India CPCB NAQI breakpoints,
            EPA Exposure Factors Handbook, and DEFRA/EPA emission factors.
          </p>
        </div>
      </footer>
    </div>
  );
}
