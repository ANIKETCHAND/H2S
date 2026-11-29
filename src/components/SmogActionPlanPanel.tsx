"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ClipboardCopy,
  Cpu,
  Leaf,
  Megaphone,
  ShieldAlert,
  Sliders,
  Sparkles,
  Wrench,
} from "lucide-react";
import { APP_CONFIG } from "@/config/app.config";
import type {
  ActionCategory,
  ActionLogInput,
  AirQualityReport,
  GeneratedSmogPlan,
  HouseholdProfile,
  IaqHack,
  RoutineStep,
} from "@/types/contracts";
import {
  SENSITIVITY_LABELS,
  buildCommunityBulletin,
  formatNumber,
  getAiModeBadge,
} from "@/utils";
import type { SimulatorControls } from "@/components/ImpactSimulatorPanel";

type PlanTabId = "routine" | "hacks" | "alternatives" | "community";

interface SmogActionPlanPanelProps {
  profile: HouseholdProfile | null;
  report: AirQualityReport | null;
  plan: GeneratedSmogPlan | null;
  isGenerating: boolean;
  isLoggingAction: boolean;
  errorMessage: string | null;
  onGeneratePlan: () => void;
  onLogAction: (input: ActionLogInput) => Promise<boolean>;
  onTestInSimulator: (label: string, patch: Partial<SimulatorControls>) => void;
}

const PLAN_TABS: readonly { id: PlanTabId; label: string }[] = [
  { id: "routine", label: "Low-Emission Daily Routine" },
  { id: "hacks", label: "Indoor Air Quality Hacks" },
  { id: "alternatives", label: "Sustainable Alternatives" },
  { id: "community", label: "Community / RWA Advisory" },
];

function inferCategoryFromStep(step: RoutineStep): ActionCategory {
  const hay = `${step.id} ${step.title} ${step.action}`.toLowerCase();
  if (/(commute|transit|roadside|traffic)/.test(hay)) return "commute";
  if (/(cook|stove|kitchen|exhaust)/.test(hay)) return "cooking";
  if (/(incense|candle|combustion|smoke)/.test(hay)) return "combustion_free";
  if (/(mask|n95|kn95)/.test(hay)) return "masking";
  if (/(hepa|corsi|purifier|filter)/.test(hay)) return "filtration";
  return "ventilation";
}

function mapHackCategoryToActionCategory(category: IaqHack["category"]): ActionCategory {
  switch (category) {
    case "filtration":
      return "filtration";
    case "cooking":
      return "cooking";
    case "combustion_free":
      return "combustion_free";
    case "sealing":
    case "ventilation":
      return "ventilation";
  }
}

function buildPatchFromText(text: string): Partial<SimulatorControls> {
  const lower = text.toLowerCase();
  if (/(corsi|merv)/.test(lower)) {
    return { enableCorsiRosenthal: true, sealWindowsDuringPeak: true };
  }
  if (/(hepa|clean room|purifier)/.test(lower)) {
    return { enableHepaPurifier: true, sealWindowsDuringPeak: true };
  }
  if (/(commute|transit|ev|mask|n95)/.test(lower)) {
    return { maskType: "n95_kn95", shiftCommuteToTransitOrEv: true };
  }
  if (/(cook|stove|induction|hood)/.test(lower)) {
    return { useExhaustHoodWhenCooking: true, switchToInductionCooking: true };
  }
  if (/(incense|candle|combustion)/.test(lower)) {
    return { eliminateIncenseAndCandles: true };
  }
  return { sealWindowsDuringPeak: true, enableCorsiRosenthal: true };
}

export function SmogActionPlanPanel({
  profile,
  report,
  plan,
  isGenerating,
  isLoggingAction,
  errorMessage,
  onGeneratePlan,
  onLogAction,
  onTestInSimulator,
}: SmogActionPlanPanelProps) {
  const [activeTab, setActiveTab] = useState<PlanTabId>("routine");
  const [showTelemetry, setShowTelemetry] = useState<boolean>(false);
  const [copiedBulletin, setCopiedBulletin] = useState<boolean>(false);
  const scopeKey = `${profile?.id ?? ""}:${plan?.id ?? ""}`;
  const [prevScopeKey, setPrevScopeKey] = useState<string>(scopeKey);
  const [loggedIds, setLoggedIds] = useState<Record<string, boolean>>({});
  const [logToast, setLogToast] = useState<string | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  if (prevScopeKey !== scopeKey) {
    setPrevScopeKey(scopeKey);
    setLoggedIds({});
  }

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const bulletinText = useMemo(() => {
    if (!report || !profile || !plan) return "";
    return buildCommunityBulletin(report, profile, plan);
  }, [report, profile, plan]);

  const handleCopyBulletin = async () => {
    if (!bulletinText) return;
    try {
      await navigator.clipboard.writeText(bulletinText);
      setCopiedBulletin(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => {
        setCopiedBulletin(false);
      }, APP_CONFIG.timings.copyFeedbackDurationMs);
    } catch {
      setCopiedBulletin(false);
    }
  };

  const handleMarkItemDone = async (params: {
    itemId: string;
    title: string;
    category: ActionCategory;
    reductionPct: number;
  }) => {
    if (!profile || !plan) return;
    const doseSaved = Math.max(
      10,
      Math.round((plan.directImpact.pm25DoseSavedUg * params.reductionPct) / 100),
    );
    const co2eSaved =
      params.category === "commute" || params.category === "cooking"
        ? Number((plan.directImpact.co2eSavedKg * 0.4).toFixed(2))
        : 0.4;
    const pm25EmittedSaved =
      params.category === "commute" ||
      params.category === "cooking" ||
      params.category === "combustion_free"
        ? Math.max(50, Math.round(plan.directImpact.pm25EmittedSavedMg * 0.35))
        : 40;

    const ok = await onLogAction({
      profileId: profile.id,
      actionKey: params.itemId.slice(0, 80),
      title: params.title.slice(0, 160),
      category: params.category,
      pm25DoseSavedUg: doseSaved,
      co2eSavedKg: co2eSaved,
      pm25EmittedSavedMg: pm25EmittedSaved,
      notes: `${plan.city} · Logged from Smog Action Plan`,
    });

    if (ok) {
      setLoggedIds((prev) => ({ ...prev, [params.itemId]: true }));
      setLogToast(`Logged "${params.title}" (-${doseSaved} µg PM2.5 dose) to tracker.`);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setLogToast(null);
      }, APP_CONFIG.timings.actionLogToastDurationMs);
    }
  };

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) => {
    let nextIndex = index;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % PLAN_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + PLAN_TABS.length) % PLAN_TABS.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = PLAN_TABS.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    const nextTab = PLAN_TABS[nextIndex];
    if (nextTab) {
      setActiveTab(nextTab.id);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const aiBadge = getAiModeBadge(plan?.telemetry.aiMode);

  return (
    <section
      id="smog-plan-section"
      aria-labelledby="smog-plan-heading"
      className="atmos-card scroll-mt-16 p-5 sm:p-7"
    >
      <div className="atmos-divider flex flex-wrap items-center justify-between gap-4 border-b pb-4">
        <div>
          <h2
            id="smog-plan-heading"
            className="atmos-ink flex items-center gap-2 text-lg font-extrabold tracking-tight sm:text-xl"
          >
            <Sparkles className="h-5 w-5 shrink-0" aria-hidden="true" />
            GenAI Personalized Smog Action Plan
          </h2>
          <p className="atmos-muted mt-1 text-xs sm:text-sm">
            {report ? `${report.city} · AQI ${report.aqi}` : "Live telemetry"} ·{" "}
            {profile
              ? `${profile.members.length}-member ${profile.city} household`
              : "Active household"}
          </p>
        </div>

        <button
          type="button"
          onClick={onGeneratePlan}
          disabled={isGenerating || !profile || !report}
          aria-busy={isGenerating}
          className="atmos-primary-btn px-4 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {isGenerating ? "Generating Smog Plan..." : "Generate Smog Action Plan"}
        </button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="atmos-hc-alert mt-4 flex items-center gap-2 rounded-2xl border border-rose-300/60 bg-rose-950/85 px-3.5 py-2.5 text-sm font-semibold text-white backdrop-blur-md"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {logToast && (
        <div
          role="status"
          className="atmos-hc-solid mt-4 flex items-center gap-2 rounded-2xl border border-emerald-300/60 bg-emerald-950/85 px-3.5 py-2.5 text-xs font-bold text-white backdrop-blur-md sm:text-sm"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{logToast}</span>
        </div>
      )}

      {!plan ? (
        <div className="atmos-card-soft mt-4 flex flex-col items-center justify-between gap-3 border-dashed border-white/30 px-5 py-5 sm:flex-row">
          <span className="atmos-ink text-sm font-semibold">
            No active plan for {profile?.city ?? "this household"} yet.
          </span>
          <button
            type="button"
            onClick={onGeneratePlan}
            disabled={isGenerating || !profile || !report}
            className="atmos-secondary-btn px-3.5 py-2 text-xs disabled:opacity-60"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Create Personalized Plan
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {/* Executive Summary + Alert Level + AI Mode Badge */}
          <div className="atmos-card-soft p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`vg-badge atmos-hc-solid inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold uppercase text-white ${
                    plan.alertLevel === "emergency" || plan.alertLevel === "high"
                      ? "border-rose-300/55 bg-rose-950/75"
                      : plan.alertLevel === "elevated"
                        ? "border-amber-300/55 bg-amber-950/75"
                        : "border-emerald-300/55 bg-emerald-950/75"
                  }`}
                >
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  Alert: {plan.alertLevel}
                </span>
                <span
                  className={`vg-badge atmos-hc-solid inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold text-white ${
                    plan.telemetry.aiMode === "gemini-live"
                      ? "border-emerald-300/55 bg-emerald-950/75"
                      : "border-white/30 bg-white/12"
                  }`}
                >
                  <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                  {aiBadge.label}
                </span>
              </div>

              <span className="atmos-muted font-mono text-xs">
                -{formatNumber(plan.directImpact.pm25DoseSavedUg, 0)} µg/day · -
                {formatNumber(plan.directImpact.co2eSavedKg, 1)} kg CO2e/wk
              </span>
            </div>

            <p className="atmos-ink mt-2.5 text-sm font-medium leading-relaxed sm:text-base">
              {plan.summary}
            </p>
          </div>

          {/* Accessible Tablist */}
          <div
            role="tablist"
            aria-label="Smog action plan sections"
            className="atmos-pill-track flex w-full flex-wrap justify-start rounded-2xl p-1.5"
          >
            {PLAN_TABS.map((tab, idx) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  id={`plan-tab-${tab.id}`}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  aria-controls={`plan-panel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`${
                    isSelected ? "atmos-pill-active" : "atmos-pill"
                  } whitespace-normal px-3.5 py-2 text-left text-xs sm:text-sm`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Tab Panel 1: Low-Emission Daily Routine */}
          {activeTab === "routine" && (
            <div
              id="plan-panel-routine"
              role="tabpanel"
              aria-labelledby="plan-tab-routine"
              className="grid grid-cols-1 gap-3 md:grid-cols-2"
            >
              {plan.routineSteps.map((step) => {
                const isLogged = Boolean(loggedIds[step.id]);
                const category = inferCategoryFromStep(step);
                return (
                  <article
                    key={step.id}
                    className="atmos-card-soft flex flex-col justify-between p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="atmos-hc-solid inline-flex items-center rounded-full border border-sky-300/40 bg-sky-950/60 px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                          {step.timeWindow}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`vg-badge atmos-hc-solid rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase text-white ${
                              step.priority === "critical"
                                ? "border-rose-300/55 bg-rose-950/75"
                                : step.priority === "high"
                                  ? "border-amber-300/55 bg-amber-950/75"
                                  : "border-white/30 bg-white/12"
                            }`}
                          >
                            {step.priority}
                          </span>
                          <span className="vg-badge atmos-hc-solid rounded-full border border-emerald-300/55 bg-emerald-950/75 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                            -{step.estimatedPm25ReductionPct}% PM2.5
                          </span>
                        </div>
                      </div>
                      <h3 className="atmos-ink mt-2.5 text-base font-extrabold">
                        {step.title}
                      </h3>
                      <p className="atmos-muted mt-1.5 text-sm font-medium leading-relaxed">
                        {step.action}
                      </p>
                      {step.rationale && (
                        <details className="group mt-2.5 text-xs">
                          <summary className="atmos-ink inline-flex cursor-pointer items-center gap-1 font-semibold underline decoration-white/35 underline-offset-4 hover:decoration-white">
                            <span>Why this helps</span>
                            <ChevronDown
                              className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-180"
                              aria-hidden="true"
                            />
                          </summary>
                          <p className="atmos-muted mt-1.5 leading-relaxed">
                            {step.rationale}
                          </p>
                        </details>
                      )}
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {step.targetGroups.map((group) => (
                          <span
                            key={group}
                            className="atmos-hc-solid rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-white"
                          >
                            {SENSITIVITY_LABELS[group]}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="atmos-divider mt-3.5 flex flex-wrap items-center gap-2 border-t pt-3">
                      <button
                        type="button"
                        disabled={isLoggingAction || !profile}
                        onClick={() =>
                          void handleMarkItemDone({
                            itemId: step.id,
                            title: step.title,
                            category,
                            reductionPct: step.estimatedPm25ReductionPct,
                          })
                        }
                        className={`${
                          isLogged
                            ? "atmos-secondary-btn border-emerald-300/60 bg-emerald-950/70 px-3 py-1.5 text-xs"
                            : "atmos-primary-btn px-3.5 py-1.5 text-xs"
                        } disabled:cursor-not-allowed disabled:opacity-60`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {isLogged ? "Logged to Tracker" : "Mark Done & Log Impact"}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onTestInSimulator(
                            step.title,
                            buildPatchFromText(`${step.id} ${step.title} ${step.action}`),
                          )
                        }
                        className="atmos-secondary-btn px-3 py-1.5 text-xs"
                      >
                        <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                        Test in Simulator
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Tab Panel 2: Indoor Air Quality Hacks */}
          {activeTab === "hacks" && (
            <div
              id="plan-panel-hacks"
              role="tabpanel"
              aria-labelledby="plan-tab-hacks"
              className="grid grid-cols-1 gap-3 md:grid-cols-2"
            >
              {plan.iaqHacks.map((hack) => {
                const isLogged = Boolean(loggedIds[hack.id]);
                const category = mapHackCategoryToActionCategory(hack.category);
                return (
                  <article
                    key={hack.id}
                    className="atmos-card-soft flex flex-col justify-between p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="atmos-ink inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
                          <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                          {hack.category.replaceAll("_", " ")}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="vg-badge atmos-hc-solid rounded-full border border-white/25 bg-white/12 px-2.5 py-0.5 text-[11px] font-bold text-white">
                            {hack.costTier === "free"
                              ? "Free ($0)"
                              : hack.costTier === "low_cost_diy"
                                ? `DIY (~$${hack.estimatedCostUsd})`
                                : `Upgrade (~$${hack.estimatedCostUsd})`}
                          </span>
                          <span className="vg-badge atmos-hc-solid rounded-full border border-emerald-300/55 bg-emerald-950/75 px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                            {hack.effectivenessPct}% effective
                          </span>
                        </div>
                      </div>
                      <h3 className="atmos-ink mt-2.5 text-base font-extrabold">
                        {hack.title}
                      </h3>
                      <ol className="atmos-muted mt-2 list-decimal space-y-1 pl-5 text-sm leading-relaxed">
                        {hack.steps.map((stepText, idx) => (
                          <li key={idx}>{stepText}</li>
                        ))}
                      </ol>
                      <details className="group atmos-hc-solid mt-3 rounded-2xl border border-amber-300/50 bg-amber-950/65 p-3 text-xs text-white">
                        <summary className="inline-flex cursor-pointer items-center gap-1.5 font-bold">
                          <span>Safety note: View precautions</span>
                          <ChevronDown
                            className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-180"
                            aria-hidden="true"
                          />
                        </summary>
                        <p className="atmos-ink mt-1.5 font-medium leading-relaxed">
                          {hack.safetyNote}
                        </p>
                      </details>
                    </div>

                    <div className="atmos-divider mt-3.5 flex flex-wrap items-center gap-2 border-t pt-3">
                      <button
                        type="button"
                        disabled={isLoggingAction || !profile}
                        onClick={() =>
                          void handleMarkItemDone({
                            itemId: hack.id,
                            title: hack.title,
                            category,
                            reductionPct: hack.effectivenessPct,
                          })
                        }
                        className={`${
                          isLogged
                            ? "atmos-secondary-btn border-emerald-300/60 bg-emerald-950/70 px-3 py-1.5 text-xs"
                            : "atmos-primary-btn px-3.5 py-1.5 text-xs"
                        } disabled:cursor-not-allowed disabled:opacity-60`}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {isLogged ? "Logged to Tracker" : "Mark Done & Log Impact"}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onTestInSimulator(
                            hack.title,
                            buildPatchFromText(`${hack.id} ${hack.title}`),
                          )
                        }
                        className="atmos-secondary-btn px-3 py-1.5 text-xs"
                      >
                        <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
                        Test in Simulator
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Tab Panel 3: Sustainable Alternatives */}
          {activeTab === "alternatives" && (
            <div
              id="plan-panel-alternatives"
              role="tabpanel"
              aria-labelledby="plan-tab-alternatives"
              className="grid grid-cols-1 gap-3 md:grid-cols-2"
            >
              {plan.sustainableAlternatives.map((alt) => (
                <article
                  key={alt.id}
                  className="atmos-card-soft p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="atmos-ink inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
                      <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
                      {alt.domain.replaceAll("_", " ")}
                    </span>
                    <span className="vg-badge atmos-hc-solid rounded-full border border-white/25 bg-white/12 px-2.5 py-0.5 text-[11px] font-bold uppercase text-white">
                      {alt.feasibility.replaceAll("_", " ")}
                    </span>
                  </div>
                  <div className="mt-2.5 space-y-1 text-sm">
                    <p className="atmos-muted">
                      <strong>Current:</strong> {alt.currentHabit}
                    </p>
                    <p className="atmos-ink font-bold">
                      <strong>Swap to:</strong> {alt.recommendedSwap}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 font-mono text-xs">
                    <span className="vg-badge atmos-hc-solid rounded-full border border-emerald-300/55 bg-emerald-950/75 px-2.5 py-1 font-bold text-white">
                      -{formatNumber(alt.co2eSavedKgPerWeek, 1)} kg CO2e/wk
                    </span>
                    <span className="vg-badge atmos-hc-solid rounded-full border border-sky-300/55 bg-sky-950/75 px-2.5 py-1 font-bold text-white">
                      -{formatNumber(alt.pm25SavedMgPerWeek, 0)} mg PM2.5/wk
                    </span>
                    <span className="vg-badge atmos-hc-solid rounded-full border border-white/25 bg-white/12 px-2.5 py-1 font-bold text-white">
                      -{formatNumber(alt.noxSavedMgPerWeek, 0)} mg NOx/wk
                    </span>
                  </div>
                </article>
              ))}
            </div>
          )}

          {/* Tab Panel 4: Community / RWA Advisory */}
          {activeTab === "community" && (
            <div
              id="plan-panel-community"
              role="tabpanel"
              aria-labelledby="plan-tab-community"
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="atmos-card-soft border-emerald-300/35 p-4">
                  <div className="atmos-muted text-xs font-bold uppercase tracking-wide">
                    100-Home Neighborhood Carbon Reduction
                  </div>
                  <div className="atmos-display-num atmos-ink mt-1 font-mono text-2xl font-bold">
                    {formatNumber(plan.directImpact.community100HomesCo2eKg, 1)} kg CO2e
                  </div>
                </div>
                <div className="atmos-card-soft border-sky-300/35 p-4">
                  <div className="atmos-muted text-xs font-bold uppercase tracking-wide">
                    100-Home Fine Particulate Reduction
                  </div>
                  <div className="atmos-display-num atmos-ink mt-1 font-mono text-2xl font-bold">
                    {formatNumber(plan.directImpact.community100HomesPm25SavedG, 1)} g PM2.5
                  </div>
                </div>
              </div>

              <div className="atmos-card-soft p-4">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="atmos-ink flex items-center gap-1.5 text-sm font-extrabold">
                    <Megaphone className="h-4 w-4" aria-hidden="true" />
                    Neighborhood / RWA Bulletin
                  </h3>
                  <button
                    type="button"
                    onClick={() => void handleCopyBulletin()}
                    className="atmos-secondary-btn px-3 py-1.5 text-xs"
                  >
                    {copiedBulletin ? (
                      <>
                        <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        Copied Bulletin
                      </>
                    ) : (
                      <>
                        <ClipboardCopy className="h-3.5 w-3.5" aria-hidden="true" />
                        Copy Bulletin
                      </>
                    )}
                  </button>
                </div>
                <pre
                  role="region"
                  tabIndex={0}
                  aria-label="Formatted neighborhood and RWA smog advisory text"
                  className="atmos-hc-solid overflow-x-auto whitespace-pre-wrap rounded-2xl border border-white/20 bg-slate-950/65 p-3.5 font-mono text-xs leading-relaxed text-white"
                >
                  {bulletinText}
                </pre>
              </div>
            </div>
          )}

          {/* Collapsible "Inspect GenAI Prompt & Grounding" Telemetry Panel */}
          <div className="atmos-divider border-t pt-3.5">
            <button
              type="button"
              aria-expanded={showTelemetry}
              aria-controls="genai-telemetry-panel"
              onClick={() => setShowTelemetry((prev) => !prev)}
              className="atmos-secondary-btn px-4 py-2 text-xs sm:text-sm"
            >
              <Cpu className="h-4 w-4" aria-hidden="true" />
              Inspect GenAI Prompt &amp; Grounding
              {showTelemetry ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            {showTelemetry && (
              <div
                id="genai-telemetry-panel"
                className="vg-terminal mt-3 rounded-2xl border border-white/20 bg-slate-950/85 p-4 text-slate-100 backdrop-blur-md"
              >
                <div className="grid grid-cols-2 gap-3 border-b border-slate-700 pb-3 text-xs sm:grid-cols-4">
                  <div>
                    <span className="block text-slate-300">Model</span>
                    <span className="font-mono font-bold text-white">
                      {plan.telemetry.model}
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-300">Execution Mode</span>
                    <span className="font-mono font-bold text-emerald-300">
                      {plan.telemetry.aiMode}
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-300">Latency</span>
                    <span className="font-mono font-bold text-white">
                      {Math.round(plan.telemetry.latencyMs)} ms
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-300">Schema Enforced</span>
                    <span className="inline-flex items-center gap-1 font-mono font-bold text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      {plan.telemetry.schemaEnforced ? "Zod JSON Schema" : "No"}
                    </span>
                  </div>
                </div>

                <div className="mt-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    Grounded Context Digest
                  </div>
                  <p className="mt-1 rounded-xl bg-slate-900 p-2.5 font-mono text-xs text-sky-200">
                    {plan.telemetry.contextDigest}
                  </p>
                </div>

                <div className="mt-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                    System Prompt Preview
                  </div>
                  <pre
                    role="region"
                    tabIndex={0}
                    aria-label="System prompt preview"
                    className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-900 p-2.5 font-mono text-xs leading-relaxed text-slate-200"
                  >
                    {plan.telemetry.systemPromptPreview}
                  </pre>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
