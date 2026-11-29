"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Info,
  PlusCircle,
  RefreshCw,
  Sliders,
  Sparkles,
  Trash2,
} from "lucide-react";
import { APP_CONFIG } from "@/config/app.config";
import type {
  ActionCategory,
  ActionLogInput,
  CommunitySummary,
  HouseholdProfile,
  ImpactSimulationInput,
  ImpactSimulationResult,
  MaskType,
} from "@/types/contracts";
import {
  ACTION_CATEGORY_LABELS,
  CIGARETTE_EQUIVALENT_CAVEAT,
  MASK_TYPE_LABELS,
  SENSITIVITY_LABELS,
  formatCountLabel,
  formatNumber,
  formatObservedTime,
  getErrorMessage,
  profileToProfileInput,
} from "@/utils";
import { simulateImpact } from "@/components/api";

export interface SimulatorControls {
  maskType: MaskType;
  enableHepaPurifier: boolean;
  enableCorsiRosenthal: boolean;
  sealWindowsDuringPeak: boolean;
  useExhaustHoodWhenCooking: boolean;
  eliminateIncenseAndCandles: boolean;
  shiftCommuteToTransitOrEv: boolean;
  switchToInductionCooking: boolean;
  commuteDaysPerWeek: number;
}

export interface SimulatorPresetRequest {
  nonce: number;
  label: string;
  patch: Partial<SimulatorControls>;
}

const SCENARIO_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  summary: string;
  patch: Partial<SimulatorControls>;
}> = [
  {
    id: "peak-lockdown",
    label: "Peak Inversion Lockdown",
    summary: "Seal windows + HEPA + Corsi-Rosenthal + N95/KN95",
    patch: {
      maskType: "n95_kn95",
      enableHepaPurifier: true,
      enableCorsiRosenthal: true,
      sealWindowsDuringPeak: true,
      useExhaustHoodWhenCooking: true,
      eliminateIncenseAndCandles: true,
      shiftCommuteToTransitOrEv: false,
      switchToInductionCooking: false,
    },
  },
  {
    id: "diy-corsi",
    label: "DIY Corsi-Rosenthal",
    summary: "Low-cost MERV-13 DIY cube + sealed windows + N95",
    patch: {
      maskType: "n95_kn95",
      enableHepaPurifier: false,
      enableCorsiRosenthal: true,
      sealWindowsDuringPeak: true,
      useExhaustHoodWhenCooking: true,
      eliminateIncenseAndCandles: true,
      shiftCommuteToTransitOrEv: false,
      switchToInductionCooking: false,
    },
  },
  {
    id: "clean-commute-induction",
    label: "Clean Commute + Induction",
    summary: "Transit/EV shift + electric induction + DIY filtration",
    patch: {
      maskType: "n95_kn95",
      enableHepaPurifier: false,
      enableCorsiRosenthal: true,
      sealWindowsDuringPeak: true,
      useExhaustHoodWhenCooking: true,
      eliminateIncenseAndCandles: true,
      shiftCommuteToTransitOrEv: true,
      switchToInductionCooking: true,
    },
  },
];

interface ImpactSimulatorPanelProps {
  profile: HouseholdProfile | null;
  ambientPm25: number | null;
  isLoadingCity?: boolean;
  communitySummary: CommunitySummary | null;
  communityLoadError?: string | null;
  isLogging: boolean;
  logError: string | null;
  externalPresetRequest?: SimulatorPresetRequest | null;
  onLogAction: (input: ActionLogInput) => Promise<boolean>;
  onDeleteLog: (id: string) => Promise<void>;
  onRetryCommunityLogs?: () => void;
}

function buildControlsForProfile(profile: HouseholdProfile | null): SimulatorControls {
  if (!profile) return { ...APP_CONFIG.defaultSimulatorControls };
  return {
    ...APP_CONFIG.defaultSimulatorControls,
    enableHepaPurifier: profile.hasHepaPurifier,
    enableCorsiRosenthal: profile.hasCorsiRosenthal || !profile.hasHepaPurifier,
    useExhaustHoodWhenCooking: true,
    eliminateIncenseAndCandles: true,
  };
}

function isIncludedInProfile(
  profile: HouseholdProfile | null,
  key: keyof Omit<SimulatorControls, "maskType" | "commuteDaysPerWeek">,
): boolean {
  if (!profile) return false;
  if (key === "enableHepaPurifier") return profile.hasHepaPurifier;
  if (key === "enableCorsiRosenthal") return profile.hasCorsiRosenthal;
  if (key === "useExhaustHoodWhenCooking") return profile.hasExhaustHood;
  return false;
}

export function ImpactSimulatorPanel({
  profile,
  ambientPm25,
  isLoadingCity = false,
  communitySummary,
  communityLoadError = null,
  isLogging,
  logError,
  externalPresetRequest = null,
  onLogAction,
  onDeleteLog,
  onRetryCommunityLogs,
}: ImpactSimulatorPanelProps) {
  const [controlsByProfile, setControlsByProfile] = useState<
    Record<string, SimulatorControls>
  >({});
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [simulation, setSimulation] = useState<ImpactSimulationResult | null>(null);
  const [simError, setSimError] = useState<string | null>(null);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [justLoggedMessage, setJustLoggedMessage] = useState<string | null>(null);
  const justLoggedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lastExternalNonce, setLastExternalNonce] = useState<number>(0);
  const commuteDaysId = useId();

  const profileKey = profile?.id ?? "__default__";
  const controls = useMemo(
    () => controlsByProfile[profileKey] ?? buildControlsForProfile(profile),
    [controlsByProfile, profileKey, profile],
  );

  if (externalPresetRequest && externalPresetRequest.nonce !== lastExternalNonce) {
    setLastExternalNonce(externalPresetRequest.nonce);
    setActivePresetId(null);
    setControlsByProfile((prev) => {
      const current = prev[profileKey] ?? buildControlsForProfile(profile);
      return {
        ...prev,
        [profileKey]: { ...current, ...externalPresetRequest.patch },
      };
    });
  }

  const updateControls = (
    updater: (prev: SimulatorControls) => SimulatorControls,
  ) => {
    setControlsByProfile((prev) => {
      const current = prev[profileKey] ?? buildControlsForProfile(profile);
      return {
        ...prev,
        [profileKey]: updater(current),
      };
    });
  };

  useEffect(() => {
    return () => {
      if (justLoggedTimerRef.current) {
        clearTimeout(justLoggedTimerRef.current);
      }
    };
  }, []);

  // Run live simulation against /api/impact/simulate once both profile and live report PM2.5 are settled
  useEffect(() => {
    if (!profile || ambientPm25 === null || isLoadingCity) return;
    const targetPm25 = ambientPm25;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsSimulating(true);
      setSimError(null);
      try {
        const payload: ImpactSimulationInput = {
          profile: profileToProfileInput(profile),
          ambientPm25: targetPm25,
          ...controls,
        };
        const res = await simulateImpact(payload, controller.signal);
        setSimulation(res);
      } catch (err) {
        if (controller.signal.aborted) return;
        setSimError(getErrorMessage(err, "Could not run impact simulation."));
      } finally {
        if (!controller.signal.aborted) {
          setIsSimulating(false);
        }
      }
    }, APP_CONFIG.timings.simulatorDebounceMs);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [profile, ambientPm25, isLoadingCity, controls]);

  const toggleControl = (
    key: keyof Omit<SimulatorControls, "maskType" | "commuteDaysPerWeek">,
  ) => {
    if (isIncludedInProfile(profile, key)) return;
    setActivePresetId(null);
    updateControls((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const applyScenarioPreset = (preset: (typeof SCENARIO_PRESETS)[number]) => {
    setActivePresetId(preset.id);
    updateControls((prev) => ({ ...prev, ...preset.patch }));
  };

  const handleLogCurrentChoices = async (
    actionKey: string,
    title: string,
    category: ActionCategory,
    fraction = 1,
  ) => {
    if (!profile || !simulation || ambientPm25 === null) return;
    const ok = await onLogAction({
      profileId: profile.id,
      actionKey,
      title,
      category,
      pm25DoseSavedUg: Number((simulation.impact.pm25DoseSavedUg * fraction).toFixed(1)),
      co2eSavedKg: Number((simulation.impact.co2eSavedKg * fraction).toFixed(2)),
      pm25EmittedSavedMg: Number(
        (simulation.impact.pm25EmittedSavedMg * fraction).toFixed(1),
      ),
      notes: `${profile.city} · Ambient PM2.5 ${formatNumber(ambientPm25, 1)} µg/m³`,
    });
    if (ok) {
      setJustLoggedMessage(`Logged "${title}" to Community Impact Tracker.`);
      if (justLoggedTimerRef.current) {
        clearTimeout(justLoggedTimerRef.current);
      }
      justLoggedTimerRef.current = setTimeout(() => {
        setJustLoggedMessage(null);
      }, APP_CONFIG.timings.actionLogToastDurationMs);
    }
  };

  const switches: ReadonlyArray<{
    key: keyof Omit<SimulatorControls, "maskType" | "commuteDaysPerWeek">;
    label: string;
    detail: string;
  }> = [
    {
      key: "enableHepaPurifier",
      label: "HEPA Air Purifier",
      detail: "True H13 HEPA",
    },
    {
      key: "enableCorsiRosenthal",
      label: "Corsi-Rosenthal DIY",
      detail: "MERV-13 DIY cube",
    },
    {
      key: "sealWindowsDuringPeak",
      label: "Seal Peak Windows",
      detail: "Close peak drafts",
    },
    {
      key: "useExhaustHoodWhenCooking",
      label: "Kitchen Exhaust Hood",
      detail: "Vent stove spikes",
    },
    {
      key: "eliminateIncenseAndCandles",
      label: "Skip Incense & Candles",
      detail: "Zero smoke peaks",
    },
    {
      key: "shiftCommuteToTransitOrEv",
      label: "Shift Commute to Transit/EV",
      detail: "Transit / EV shift",
    },
    {
      key: "switchToInductionCooking",
      label: "Switch to Induction",
      detail: "Zero gas NO2",
    },
  ];

  return (
    <section
      id="impact-simulator-section"
      aria-labelledby="impact-simulator-heading"
      className="atmos-card scroll-mt-16 p-5 sm:p-7"
    >
      <div className="atmos-divider border-b pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2
              id="impact-simulator-heading"
              className="atmos-ink flex items-center gap-2 text-lg font-extrabold tracking-tight sm:text-xl"
            >
              <Sliders className="h-5 w-5 shrink-0" aria-hidden="true" />
              Interactive Direct Impact Simulator &amp; Community Tracker
            </h2>
          </div>
          {externalPresetRequest && (
            <span className="vg-badge atmos-hc-solid inline-flex items-center gap-1 rounded-full border border-sky-300/45 bg-sky-950/75 px-3 py-1 text-xs font-bold text-white">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Testing: {externalPresetRequest.label}
            </span>
          )}
        </div>

        {/* One-Click Scenario Preset Chips */}
        <div
          role="group"
          aria-label="Impact simulator scenario presets"
          className="mt-3.5 flex flex-wrap items-center gap-2"
        >
          <span className="atmos-muted text-xs font-semibold">
            Presets:
          </span>
          {SCENARIO_PRESETS.map((preset) => {
            const isSelected = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isSelected}
                title={preset.summary}
                onClick={() => applyScenarioPreset(preset)}
                className={`${
                  isSelected ? "atmos-pill-active" : "atmos-pill"
                } whitespace-normal px-3.5 py-1.5 text-left text-xs`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Simulator Controls */}
        <div className="space-y-4 lg:col-span-5">
          {/* Mask Selector */}
          <div className="atmos-card-soft p-4">
            <span className="atmos-muted block text-xs font-bold uppercase tracking-wider">
              Outdoor Mask Protection
            </span>
            <div
              role="radiogroup"
              aria-label="Outdoor mask filtration level"
              className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3"
            >
              {(["none", "surgical", "n95_kn95"] as MaskType[]).map((maskKey) => {
                const isSelected = controls.maskType === maskKey;
                const meta = MASK_TYPE_LABELS[maskKey];
                return (
                  <button
                    key={maskKey}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => {
                      setActivePresetId(null);
                      updateControls((prev) => ({ ...prev, maskType: maskKey }));
                    }}
                    className={`rounded-2xl border p-2.5 text-left transition ${
                      isSelected
                        ? "border-white bg-white text-slate-900 shadow-sm"
                        : "atmos-card-soft border-white/20 hover:border-white/45 hover:bg-white/10"
                    }`}
                  >
                    <div className="text-xs font-extrabold">{meta.label}</div>
                    <div className="mt-0.5 text-[11px] font-medium">
                      {meta.protection}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggle Switches */}
          <div className="atmos-card-soft p-4">
            <span className="atmos-muted block text-xs font-bold uppercase tracking-wider">
              Indoor &amp; Lifestyle Interventions
            </span>
            <div className="mt-2.5 space-y-2">
              {switches.map((item) => {
                const included = isIncludedInProfile(profile, item.key);
                const checked = included || controls[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-disabled={included || undefined}
                    onClick={() => toggleControl(item.key)}
                    className={`atmos-hc-solid flex w-full items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 text-left text-white transition ${
                      included ? "cursor-default" : ""
                    } ${
                      checked
                        ? "border-emerald-300/65 bg-emerald-950/60 hover:bg-emerald-950/75"
                        : "border-white/20 bg-slate-950/35 hover:border-white/40 hover:bg-white/12"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="atmos-ink flex flex-wrap items-center gap-1.5 text-sm font-bold">
                        <span>{item.label}</span>
                        {included && (
                          <span className="vg-badge rounded-full border border-white/30 bg-white/15 px-2 py-0.5 text-[10px] font-extrabold">
                            Included in profile
                          </span>
                        )}
                      </div>
                      <div className="atmos-muted text-xs">
                        {item.detail}
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`vg-switch-track inline-flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 transition ${
                        checked
                          ? "border-emerald-200/70 bg-emerald-500"
                          : "border-white/30 bg-slate-600/80"
                      }`}
                    >
                      <span
                        className={`vg-switch-thumb h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                          checked ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Commute Days Slider */}
            <div className="atmos-divider mt-4 border-t pt-3">
              <div className="atmos-ink flex items-center justify-between text-xs font-bold">
                <label htmlFor={commuteDaysId}>Commute Days per Week</label>
                <span className="font-mono text-sm font-extrabold">
                  {formatCountLabel(controls.commuteDaysPerWeek, "day")}/wk
                </span>
              </div>
              <input
                id={commuteDaysId}
                type="range"
                min={0}
                max={7}
                step={1}
                value={controls.commuteDaysPerWeek}
                onChange={(e) => {
                  setActivePresetId(null);
                  updateControls((prev) => ({
                    ...prev,
                    commuteDaysPerWeek: Number(e.target.value),
                  }));
                }}
                className="mt-2 w-full accent-sky-400"
              />
            </div>
          </div>
        </div>

        {/* Right: Live Results + Log Buttons + Community Tracker */}
        <div className="space-y-4 lg:col-span-7">
          {simError && (
            <div
              role="alert"
              className="atmos-hc-alert flex items-center gap-2 rounded-2xl border border-rose-300/60 bg-rose-950/85 px-3.5 py-2.5 text-sm font-semibold text-white backdrop-blur-md"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{simError}</span>
            </div>
          )}

          {!simulation && !simError && (
            <div
              className="atmos-card-soft atmos-muted p-4 text-xs"
              aria-live="polite"
            >
              Calculating live indoor PM2.5 and per-member inhalation impact...
            </div>
          )}

          {simulation && (
            <>
              {/* Before / After Indoor PM2.5 + Key Metrics */}
              <div className="atmos-card-soft p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="atmos-ink text-sm font-extrabold sm:text-base">
                    Simulated Daily Exposure &amp; Emissions Impact
                  </h3>
                  <span className="vg-badge atmos-hc-solid rounded-full border border-emerald-300/55 bg-emerald-950/75 px-3 py-0.5 font-mono text-xs font-extrabold text-white">
                    -{formatNumber(simulation.indoorReductionPct, 0)}% Indoor PM2.5
                    {isSimulating ? " · Updating" : ""}
                  </span>
                </div>

                {/* Visual Before / After Indoor PM2.5 Bars */}
                <div className="mt-3.5 space-y-2.5 text-xs font-semibold">
                  <div>
                    <div className="atmos-ink flex justify-between">
                      <span className="atmos-muted">Baseline Indoor PM2.5</span>
                      <span className="font-mono font-bold">
                        {formatNumber(simulation.indoorPm25BaselineUgM3, 1)} µg/m³
                      </span>
                    </div>
                    <div className="atmos-hc-solid mt-1.5 h-2.5 w-full overflow-hidden rounded-full border border-white/20 bg-slate-950/50">
                      <div
                        className="vg-bar-fill h-full rounded-full bg-amber-500"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(
                              8,
                              (simulation.indoorPm25BaselineUgM3 /
                                Math.max(20, simulation.indoorPm25BaselineUgM3)) *
                                100,
                            ),
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="atmos-ink flex justify-between">
                      <span>Mitigated Indoor PM2.5</span>
                      <span className="font-mono font-bold">
                        {formatNumber(simulation.indoorPm25MitigatedUgM3, 1)} µg/m³
                      </span>
                    </div>
                    <div className="atmos-hc-solid mt-1.5 h-2.5 w-full overflow-hidden rounded-full border border-white/20 bg-slate-950/50">
                      <div
                        className="vg-bar-fill h-full rounded-full bg-emerald-500 transition-all"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(
                              4,
                              simulation.indoorPm25BaselineUgM3 > 0
                                ? (simulation.indoorPm25MitigatedUgM3 /
                                    simulation.indoorPm25BaselineUgM3) *
                                    100
                                : 10,
                            ),
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* 4 Quantitative Impact Cards */}
                <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="atmos-card-soft p-3">
                    <div className="atmos-muted text-[11px] font-bold uppercase tracking-wide">
                      Dose Avoided
                    </div>
                    <div className="atmos-display-num atmos-ink mt-1 font-mono text-lg font-bold">
                      {formatNumber(simulation.impact.pm25DoseSavedUg, 0)} µg
                    </div>
                    <div className="atmos-muted text-[11px]">PM2.5 / day</div>
                  </div>

                  <div className="atmos-card-soft p-3">
                    <div className="atmos-muted text-[11px] font-bold uppercase tracking-wide">
                      Cigarette Equiv.
                    </div>
                    <div className="atmos-display-num atmos-ink mt-1 font-mono text-lg font-bold">
                      {formatNumber(simulation.impact.cigaretteEquivalentReduced, 1)}
                    </div>
                    <div className="atmos-muted text-[11px]">per-person / day avoided</div>
                  </div>

                  <div className="atmos-card-soft p-3">
                    <div className="atmos-muted text-[11px] font-bold uppercase tracking-wide">
                      CO2e Saved
                    </div>
                    <div className="atmos-display-num atmos-ink mt-1 font-mono text-lg font-bold">
                      {formatNumber(simulation.impact.co2eSavedKg, 1)} kg
                    </div>
                    <div className="atmos-muted text-[11px]">weekly footprint</div>
                  </div>

                  <div className="atmos-card-soft p-3">
                    <div className="atmos-muted text-[11px] font-bold uppercase tracking-wide">
                      100-Home Scale
                    </div>
                    <div className="atmos-display-num atmos-ink mt-1 font-mono text-lg font-bold">
                      {formatNumber(simulation.impact.community100HomesCo2eKg, 0)} kg
                    </div>
                    <div className="atmos-muted text-[11px]">
                      CO2e + {formatNumber(simulation.impact.community100HomesPm25SavedG, 0)}g PM2.5
                    </div>
                  </div>
                </div>

                {/* Berkeley Earth Explicit Scientific Caveat */}
                <details className="group mt-3 text-xs">
                  <summary className="atmos-muted inline-flex cursor-pointer items-center gap-1.5 font-semibold hover:underline">
                    <Info className="atmos-ink h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Berkeley Earth heuristic caveat</span>
                    <ChevronDown
                      className="h-3.5 w-3.5 shrink-0 transition-transform group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="atmos-muted mt-1.5 pl-5 leading-relaxed">
                    {CIGARETTE_EQUIVALENT_CAVEAT}
                  </p>
                </details>

                {/* Per-member dose breakdown */}
                {simulation.memberExposureBreakdown.length > 0 && (
                  <div
                    role="region"
                    tabIndex={0}
                    aria-label="Per-member daily PM2.5 inhalation dose table container"
                    className="atmos-card-soft mt-3 overflow-x-auto p-1"
                  >
                    <table
                      aria-label="Per-member daily PM2.5 inhalation dose breakdown"
                      className="w-full border-collapse text-left text-xs"
                    >
                      <thead className="atmos-divider atmos-muted border-b text-[11px] uppercase tracking-wide">
                        <tr>
                          <th scope="col" className="px-2.5 py-2 font-bold">
                            Member
                          </th>
                          <th scope="col" className="px-2.5 py-2 font-bold">
                            Sensitivity
                          </th>
                          <th scope="col" className="px-2.5 py-2 font-bold">
                            Baseline
                          </th>
                          <th scope="col" className="px-2.5 py-2 font-bold">
                            Mitigated
                          </th>
                          <th scope="col" className="px-2.5 py-2 font-bold">
                            Dose Saved
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {simulation.memberExposureBreakdown.map((row, idx) => (
                          <tr key={`${row.memberName}-${idx}`} className="atmos-divider border-b last:border-b-0">
                            <td className="atmos-ink px-2.5 py-2 font-bold">
                              {row.memberName}
                            </td>
                            <td className="atmos-muted px-2.5 py-2">
                              {SENSITIVITY_LABELS[row.sensitivity]}
                            </td>
                            <td className="atmos-muted px-2.5 py-2 font-mono">
                              {formatNumber(row.baselineDoseUg, 0)} µg
                            </td>
                            <td className="atmos-ink px-2.5 py-2 font-mono">
                              {formatNumber(row.mitigatedDoseUg, 0)} µg
                            </td>
                            <td className="atmos-ink px-2.5 py-2 font-mono font-bold">
                              {formatNumber(row.doseSavedUg, 0)} µg
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Log Action Buttons */}
                <div className="atmos-divider mt-4 flex flex-wrap items-center gap-2 border-t pt-3.5">
                  <button
                    type="button"
                    disabled={isLogging || !profile}
                    onClick={() =>
                      void handleLogCurrentChoices(
                        "bundle-clean-air-protocol",
                        `Adopted Clean-Air Smog Protocol (${MASK_TYPE_LABELS[controls.maskType].label} + IAQ)`,
                        controls.enableHepaPurifier || controls.enableCorsiRosenthal
                          ? "filtration"
                          : "ventilation",
                        1,
                      )
                    }
                    className="atmos-primary-btn px-4 py-2 text-xs disabled:opacity-60 sm:text-sm"
                  >
                    <PlusCircle className="h-4 w-4" aria-hidden="true" />
                    Log This Choice to Tracker
                  </button>

                  {controls.shiftCommuteToTransitOrEv && (
                    <button
                      type="button"
                      disabled={isLogging || !profile}
                      onClick={() =>
                        void handleLogCurrentChoices(
                          "commute-transit-ev",
                          "Shifted Daily Commute to Transit / EV",
                          "commute",
                          0.5,
                        )
                      }
                      className="atmos-secondary-btn px-3.5 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      + Log Clean Commute
                    </button>
                  )}

                  {controls.enableCorsiRosenthal && (
                    <button
                      type="button"
                      disabled={isLogging || !profile}
                      onClick={() =>
                        void handleLogCurrentChoices(
                          "diy-corsi-rosenthal",
                          "Ran Corsi-Rosenthal MERV-13 Box Purifier",
                          "filtration",
                          0.6,
                        )
                      }
                      className="atmos-secondary-btn px-3.5 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      + Log DIY Purifier
                    </button>
                  )}
                </div>

                {justLoggedMessage && (
                  <p
                    role="status"
                    className="atmos-hc-solid mt-2.5 flex items-center gap-1.5 rounded-xl border border-emerald-300/50 bg-emerald-950/75 px-3 py-2 text-xs font-bold text-white"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {justLoggedMessage}
                  </p>
                )}

                {logError && (
                  <div
                    role="alert"
                    className="atmos-hc-alert mt-2.5 flex items-center gap-1.5 rounded-xl border border-rose-300/60 bg-rose-950/85 px-3 py-2 text-xs font-bold text-white"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{logError}</span>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Community Impact Tracker & Log Feed */}
          <div className="atmos-card-soft p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="atmos-ink flex items-center gap-1.5 text-sm font-extrabold sm:text-base">
                <Activity className="h-4 w-4" aria-hidden="true" />
                Community Impact Tracker
              </h3>
              {communitySummary && (
                <span className="atmos-muted font-mono text-xs font-bold">
                  {formatCountLabel(communitySummary.totalActionsLogged, "action")} ·{" "}
                  {formatCountLabel(communitySummary.activeHouseholds, "household")}
                </span>
              )}
            </div>

            {communitySummary ? (
              <>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div className="atmos-card-soft p-2.5">
                    <span className="atmos-muted block">Total Dose Avoided</span>
                    <span className="atmos-ink font-mono text-sm font-extrabold">
                      {formatNumber(communitySummary.totalPm25DoseSavedUg, 0)} µg
                    </span>
                  </div>
                  <div className="atmos-card-soft p-2.5">
                    <span className="atmos-muted block">Total CO2e Saved</span>
                    <span className="atmos-ink font-mono text-sm font-extrabold">
                      {formatNumber(communitySummary.totalCo2eSavedKg, 1)} kg
                    </span>
                  </div>
                  <div className="atmos-card-soft p-2.5">
                    <span className="atmos-muted block">Cigarette Equiv.</span>
                    <span className="atmos-ink font-mono text-sm font-extrabold">
                      {formatNumber(communitySummary.cigaretteEquivalentsAvoided, 1)}
                    </span>
                    <span className="atmos-muted block text-[10px]">
                      resting adult-days equiv.
                    </span>
                  </div>
                  <div className="atmos-card-soft p-2.5">
                    <span className="atmos-muted block">100-Home Projection</span>
                    <span className="atmos-ink font-mono text-sm font-extrabold">
                      {formatNumber(communitySummary.projected100HomesCo2eKg, 0)} kg
                    </span>
                  </div>
                </div>

                {communitySummary.recentActions.length > 0 ? (
                  <ul className="atmos-card-soft mt-3">
                    {communitySummary.recentActions.slice(0, 8).map((entry) => (
                      <li
                        key={entry.id}
                        className="atmos-divider flex items-center justify-between gap-2 border-b px-3.5 py-2.5 text-xs last:border-b-0"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="atmos-ink font-bold">
                              {entry.title}
                            </span>
                            <span className="atmos-hc-solid rounded-full border border-white/25 bg-white/10 px-2 py-0.5 text-[10px] font-bold text-white">
                              {ACTION_CATEGORY_LABELS[entry.category]}
                            </span>
                          </div>
                          <div className="atmos-muted mt-0.5 font-mono text-[11px]">
                            -{formatNumber(entry.pm25DoseSavedUg, 0)} µg PM2.5 ·{" "}
                            -{formatNumber(entry.co2eSavedKg, 1)} kg CO2e ·{" "}
                            {formatObservedTime(entry.completedAtIso)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void onDeleteLog(entry.id)}
                          aria-label={`Delete action ${entry.title}`}
                          className="atmos-pill shrink-0 p-1.5 hover:border-rose-300/70 hover:bg-rose-950/60"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="atmos-muted mt-3 text-xs">
                    No actions logged yet.
                  </p>
                )}
              </>
            ) : communityLoadError ? (
              <div
                role="alert"
                className="atmos-hc-alert mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300/60 bg-rose-950/85 px-3 py-2.5 text-xs font-semibold text-white"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{communityLoadError}</span>
                </div>
                {onRetryCommunityLogs && (
                  <button
                    type="button"
                    onClick={onRetryCommunityLogs}
                    className="atmos-secondary-btn px-2.5 py-1 text-xs"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Retry
                  </button>
                )}
              </div>
            ) : (
              <p className="atmos-muted mt-2 text-xs" aria-live="polite">
                Loading community impact tracker...
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
