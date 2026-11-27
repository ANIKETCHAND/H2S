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
  seniorMode: boolean;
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
  seniorMode,
  onGeneratePlan,
  onLogAction,
  onTestInSimulator,
}: SmogActionPlanPanelProps) {
  const [activeTab, setActiveTab] = useState<PlanTabId>("routine");
  const [showTelemetry, setShowTelemetry] = useState<boolean>(false);
  const [copiedBulletin, setCopiedBulletin] = useState<boolean>(false);
  const [loggedIds, setLoggedIds] = useState<Record<string, boolean>>({});
  const [logToast, setLogToast] = useState<string | null>(null);
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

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
      className="vg-card vg-bento-card scroll-mt-16 rounded-2xl border border-slate-300 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <span className="vg-badge mb-1.5 inline-flex items-center gap-1 rounded-full border border-blue-700 bg-blue-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-blue-950">
            Grounded GenAI Synthesis
          </span>
          <h2
            id="smog-plan-heading"
            className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:text-xl"
          >
            <Sparkles className="h-5 w-5 text-[#0B4F9C]" aria-hidden="true" />
            GenAI Personalized Smog Action Plan
          </h2>
          <p className="vg-muted-text mt-1 text-xs text-slate-700 sm:text-sm">
            Structured routine, low-cost IAQ upgrades, sustainable swaps, and RWA
            advisory grounded in{" "}
            {report ? `${report.city} (${report.aqi} AQI)` : "live telemetry"} and{" "}
            {profile
              ? `${profile.members.length}-member ${profile.city} household`
              : "your active household"}
            .
          </p>
        </div>

        <button
          type="button"
          onClick={onGeneratePlan}
          disabled={isGenerating || !profile || !report}
          aria-busy={isGenerating}
          className="vg-primary-btn inline-flex items-center gap-2 rounded-xl bg-[#0B4F9C] px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#083D7A] disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {isGenerating ? "Generating Smog Plan..." : "Generate Smog Action Plan"}
        </button>
      </div>

      {errorMessage && (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2 rounded-lg border-2 border-red-700 bg-red-50 px-3.5 py-2.5 text-sm font-semibold text-red-950"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {logToast && (
        <div
          role="status"
          className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-700 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-950 sm:text-sm"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-800" aria-hidden="true" />
          <span>{logToast}</span>
        </div>
      )}

      {!plan ? (
        <div className="vg-subcard mt-4 rounded-xl border border-dashed border-slate-400 bg-slate-50/70 p-6 text-center">
          <p className="text-sm font-semibold text-slate-900 sm:text-base">
            No personalized smog action plan generated yet for this household.
          </p>
          <p className="vg-muted-text mt-1 text-xs text-slate-700 sm:text-sm">
            Click <strong>Generate Smog Action Plan</strong> above to synthesize a
            tailored daily schedule, IAQ hacks, sustainable swaps, and neighborhood
            advisory with full prompt telemetry.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          {/* Executive Summary + Alert Level + AI Mode Badge */}
          <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/80 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`vg-badge inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold uppercase ${
                    plan.alertLevel === "emergency" || plan.alertLevel === "high"
                      ? "border-red-700 bg-red-50 text-red-900"
                      : plan.alertLevel === "elevated"
                        ? "border-amber-700 bg-amber-50 text-amber-900"
                        : "border-emerald-700 bg-emerald-50 text-emerald-900"
                  }`}
                >
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                  Alert: {plan.alertLevel}
                </span>
                <span
                  className={`vg-badge inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${aiBadge.classes}`}
                >
                  <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                  {aiBadge.label}
                </span>
              </div>

              <span className="vg-muted-text font-mono text-xs text-slate-700">
                Dose avoided: {formatNumber(plan.directImpact.pm25DoseSavedUg, 0)} µg/day ·
                CO2e saved: {formatNumber(plan.directImpact.co2eSavedKg, 1)} kg/wk
              </span>
            </div>

            <p className="mt-2.5 text-sm font-medium text-slate-900 sm:text-base">
              {plan.summary}
            </p>
          </div>

          {/* Accessible Tablist */}
          <div
            role="tablist"
            aria-label="Smog action plan sections"
            className="vg-pill-track flex w-full flex-wrap justify-start rounded-2xl p-1"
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
                  className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition sm:text-sm ${
                    isSelected
                      ? "border-[#0B4F9C] bg-[#0B4F9C] text-white shadow-xs"
                      : "border-transparent bg-transparent text-slate-900 hover:bg-white"
                  }`}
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
                    className="vg-subcard flex flex-col justify-between rounded-xl border border-slate-300 bg-white p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-extrabold text-[#0B4F9C]">
                          {step.timeWindow}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-bold uppercase ${
                              step.priority === "critical"
                                ? "border-red-700 bg-red-50 text-red-900"
                                : step.priority === "high"
                                  ? "border-amber-700 bg-amber-50 text-amber-900"
                                  : "border-slate-400 bg-slate-100 text-slate-900"
                            }`}
                          >
                            {step.priority}
                          </span>
                          <span className="rounded-full border border-emerald-700 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-900">
                            -{step.estimatedPm25ReductionPct}% PM2.5
                          </span>
                        </div>
                      </div>
                      <h3 className="mt-2 text-base font-extrabold text-slate-900">
                        {step.title}
                      </h3>
                      <p className="mt-1 text-sm font-medium text-slate-900">
                        {step.action}
                      </p>
                      {!seniorMode && (
                        <p className="vg-muted-text mt-1.5 text-xs text-slate-700">
                          Why: {step.rationale}
                        </p>
                      )}
                      <div className="mt-2.5 flex flex-wrap gap-1">
                        {step.targetGroups.map((group) => (
                          <span
                            key={group}
                            className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-800"
                          >
                            {SENSITIVITY_LABELS[group]}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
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
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                          isLogged
                            ? "vg-secondary-btn border-emerald-700 bg-emerald-50 text-emerald-950"
                            : "vg-primary-btn border-[#0B4F9C] bg-[#0B4F9C] text-white hover:bg-[#083D7A]"
                        }`}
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
                        className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-lg border border-slate-400 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 transition hover:bg-slate-100"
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
                    className="vg-subcard flex flex-col justify-between rounded-xl border border-slate-300 bg-white p-4"
                  >
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-xs font-bold uppercase text-[#0B4F9C]">
                          <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
                          {hack.category.replaceAll("_", " ")}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="rounded-full border border-slate-400 bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-900">
                            {hack.costTier === "free"
                              ? "Free ($0)"
                              : hack.costTier === "low_cost_diy"
                                ? `Low-Cost DIY (~$${hack.estimatedCostUsd})`
                                : `Upgrade (~$${hack.estimatedCostUsd})`}
                          </span>
                          <span className="rounded-full border border-emerald-700 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-900">
                            {hack.effectivenessPct}% effective
                          </span>
                        </div>
                      </div>
                      <h3 className="mt-2 text-base font-extrabold text-slate-900">
                        {hack.title}
                      </h3>
                      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-900">
                        {hack.steps.map((stepText, idx) => (
                          <li key={idx}>{stepText}</li>
                        ))}
                      </ol>
                      <div className="mt-3 rounded-lg border border-amber-700/60 bg-amber-50 p-2.5 text-xs font-semibold text-amber-950">
                        Safety note: {hack.safetyNote}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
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
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                          isLogged
                            ? "vg-secondary-btn border-emerald-700 bg-emerald-50 text-emerald-950"
                            : "vg-primary-btn border-[#0B4F9C] bg-[#0B4F9C] text-white hover:bg-[#083D7A]"
                        }`}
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
                        className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-lg border border-slate-400 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 transition hover:bg-slate-100"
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
                  className="vg-subcard rounded-xl border border-slate-300 bg-white p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-bold uppercase text-emerald-900">
                      <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
                      {alt.domain.replaceAll("_", " ")}
                    </span>
                    <span className="rounded-full border border-slate-400 bg-slate-100 px-2 py-0.5 text-[11px] font-bold uppercase text-slate-900">
                      {alt.feasibility.replaceAll("_", " ")}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1 text-sm">
                    <p className="vg-muted-text text-slate-700">
                      <strong>Current:</strong> {alt.currentHabit}
                    </p>
                    <p className="font-bold text-slate-900">
                      <strong>Swap to:</strong> {alt.recommendedSwap}
                    </p>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 font-mono text-xs">
                    <span className="rounded-md border border-emerald-700 bg-emerald-50 px-2 py-1 font-bold text-emerald-900">
                      -{formatNumber(alt.co2eSavedKgPerWeek, 1)} kg CO2e/wk
                    </span>
                    <span className="rounded-md border border-blue-700 bg-blue-50 px-2 py-1 font-bold text-blue-900">
                      -{formatNumber(alt.pm25SavedMgPerWeek, 0)} mg PM2.5/wk
                    </span>
                    <span className="rounded-md border border-slate-400 bg-slate-100 px-2 py-1 font-bold text-slate-900">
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
                <div className="vg-subcard rounded-xl border border-emerald-700 bg-emerald-50/70 p-4">
                  <div className="text-xs font-bold uppercase text-emerald-900">
                    100-Home Neighborhood Carbon Reduction
                  </div>
                  <div className="mt-1 font-mono text-2xl font-black text-emerald-950">
                    {formatNumber(plan.directImpact.community100HomesCo2eKg, 1)} kg CO2e
                  </div>
                  <p className="mt-1 text-xs font-medium text-emerald-950">
                    Estimated collective CO2e avoided if 100 local homes adopt these swaps.
                  </p>
                </div>
                <div className="vg-subcard rounded-xl border border-blue-700 bg-blue-50/70 p-4">
                  <div className="text-xs font-bold uppercase text-blue-900">
                    100-Home Fine Particulate Reduction
                  </div>
                  <div className="mt-1 font-mono text-2xl font-black text-blue-950">
                    {formatNumber(plan.directImpact.community100HomesPm25SavedG, 1)} g PM2.5
                  </div>
                  <p className="mt-1 text-xs font-medium text-blue-950">
                    Direct tailpipe &amp; indoor combustion PM2.5 prevented neighborhood-wide.
                  </p>
                </div>
              </div>

              <div className="vg-subcard rounded-xl border border-slate-300 bg-white p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
                    <Megaphone className="h-4 w-4 text-[#0B4F9C]" aria-hidden="true" />
                    Ready-to-Share Neighborhood / RWA &amp; School Bulletin
                  </h3>
                  <button
                    type="button"
                    onClick={() => void handleCopyBulletin()}
                    className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-lg border border-slate-400 bg-white px-3 py-1.5 text-xs font-bold text-slate-900 hover:bg-slate-100"
                  >
                    {copiedBulletin ? (
                      <>
                        <ClipboardCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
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
                  className="overflow-x-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-900"
                >
                  {bulletinText}
                </pre>
              </div>
            </div>
          )}

          {/* Collapsible "Inspect GenAI Prompt & Grounding" Telemetry Panel */}
          <div className="border-t border-slate-200 pt-3">
            <button
              type="button"
              aria-expanded={showTelemetry}
              aria-controls="genai-telemetry-panel"
              onClick={() => setShowTelemetry((prev) => !prev)}
              className="vg-secondary-btn inline-flex items-center gap-2 rounded-lg border border-slate-400 bg-white px-3.5 py-2 text-xs font-bold text-slate-900 transition hover:bg-slate-100 sm:text-sm"
            >
              <Cpu className="h-4 w-4 text-[#0B4F9C]" aria-hidden="true" />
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
                className="vg-terminal mt-3 rounded-xl border border-slate-700 bg-slate-950 p-4 text-slate-100"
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
                  <p className="mt-1 rounded bg-slate-900 p-2.5 font-mono text-xs text-blue-200">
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
                    className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap rounded bg-slate-900 p-2.5 font-mono text-xs leading-relaxed text-slate-200"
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
