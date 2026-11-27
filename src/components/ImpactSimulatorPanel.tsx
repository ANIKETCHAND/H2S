"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Info,
  PlusCircle,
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
  communitySummary: CommunitySummary | null;
  isLogging: boolean;
  logError: string | null;
  externalPresetRequest?: SimulatorPresetRequest | null;
  onLogAction: (input: ActionLogInput) => Promise<boolean>;
  onDeleteLog: (id: string) => Promise<void>;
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

export function ImpactSimulatorPanel({
  profile,
  ambientPm25,
  communitySummary,
  isLogging,
  logError,
  externalPresetRequest = null,
  onLogAction,
  onDeleteLog,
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

  // Run live simulation against /api/impact/simulate once both profile and live report PM2.5 are ready
  useEffect(() => {
    if (!profile || ambientPm25 === null) return;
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
  }, [profile, ambientPm25, controls]);

  const toggleControl = (
    key: keyof Omit<SimulatorControls, "maskType" | "commuteDaysPerWeek">,
  ) => {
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
      detail: "True H13 HEPA filtration",
    },
    {
      key: "enableCorsiRosenthal",
      label: "Corsi-Rosenthal DIY",
      detail: "MERV-13 box-fan cube",
    },
    {
      key: "sealWindowsDuringPeak",
      label: "Seal Peak Windows",
      detail: "Close drafts during inversion",
    },
    {
      key: "useExhaustHoodWhenCooking",
      label: "Kitchen Exhaust Hood",
      detail: "Vent stove spikes outdoors",
    },
    {
      key: "eliminateIncenseAndCandles",
      label: "Skip Incense & Candles",
      detail: "Eliminate indoor smoke peaks",
    },
    {
      key: "shiftCommuteToTransitOrEv",
      label: "Shift Commute to Transit/EV",
      detail: "Avoid tailpipe emissions",
    },
    {
      key: "switchToInductionCooking",
      label: "Switch to Induction",
      detail: "Zero indoor NO2 & gas soot",
    },
  ];

  return (
    <section
      id="impact-simulator-section"
      aria-labelledby="impact-simulator-heading"
      className="vg-card vg-bento-card scroll-mt-16 rounded-2xl border border-slate-300 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <span className="vg-badge mb-1.5 inline-flex items-center gap-1 rounded-full border border-emerald-700 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-950">
              EPA Dose &amp; DEFRA/EPA Physics
            </span>
            <h2
              id="impact-simulator-heading"
              className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:text-xl"
            >
              <Sliders className="h-5 w-5 text-[#0B4F9C]" aria-hidden="true" />
              Interactive Direct Impact Simulator &amp; Community Tracker
            </h2>
            <p className="vg-muted-text mt-1 text-xs text-slate-700 sm:text-sm">
              Choose a scenario preset or toggle protections to quantify indoor PM2.5
              reduction, per-member µg dose avoided (EPA Exposure Factors Handbook),
              emissions saved, and log choices to SQLite.
            </p>
          </div>
          {externalPresetRequest && (
            <span className="vg-badge inline-flex items-center gap-1 rounded-full border border-blue-700 bg-blue-50 px-2.5 py-0.5 text-xs font-bold text-blue-900">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Testing: {externalPresetRequest.label}
            </span>
          )}
        </div>

        {/* One-Click Scenario Preset Chips */}
        <div
          role="group"
          aria-label="Impact simulator scenario presets"
          className="mt-3 flex flex-wrap items-center gap-2"
        >
          <span className="vg-muted-text text-xs font-bold text-slate-700">
            Quick scenarios:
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
                className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                  isSelected
                    ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                    : "border-slate-400 bg-slate-50 text-slate-900 hover:bg-blue-50 hover:text-[#0B4F9C]"
                }`}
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
          <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/70 p-4">
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-800">
              Outdoor Mask Protection
            </span>
            <div
              role="radiogroup"
              aria-label="Outdoor mask filtration level"
              className="mt-2.5 grid grid-cols-3 gap-2"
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
                    className={`rounded-lg border p-2 text-left transition ${
                      isSelected
                        ? "border-[#0B4F9C] bg-[#0B4F9C] text-white"
                        : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
                    }`}
                  >
                    <div className="text-xs font-extrabold">{meta.label}</div>
                    <div
                      className={`text-[11px] ${
                        isSelected ? "text-blue-100" : "text-slate-700"
                      }`}
                    >
                      {meta.protection}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Toggle Switches */}
          <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/70 p-4">
            <span className="block text-xs font-bold uppercase tracking-wider text-slate-800">
              Indoor &amp; Lifestyle Interventions
            </span>
            <div className="mt-2.5 space-y-2">
              {switches.map((item) => {
                const checked = controls[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    onClick={() => toggleControl(item.key)}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition ${
                      checked
                        ? "border-emerald-700 bg-emerald-50 text-slate-900"
                        : "border-slate-300 bg-white text-slate-900 hover:bg-slate-100"
                    }`}
                  >
                    <div>
                      <div className="text-sm font-bold">{item.label}</div>
                      <div className="vg-muted-text text-xs text-slate-700">
                        {item.detail}
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition ${
                        checked ? "bg-emerald-700" : "bg-slate-400"
                      }`}
                    >
                      <span
                        className={`h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                          checked ? "translate-x-5" : "translate-x-0"
                        }`}
                      />
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Commute Days Slider */}
            <div className="mt-4 border-t border-slate-300 pt-3">
              <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                <label htmlFor={commuteDaysId}>Commute Days per Week</label>
                <span className="font-mono text-sm text-[#0B4F9C]">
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
                className="mt-1.5 w-full accent-[#0B4F9C]"
              />
            </div>
          </div>
        </div>

        {/* Right: Live Results + Log Buttons + Community Tracker */}
        <div className="space-y-4 lg:col-span-7">
          {simError && (
            <div
              role="alert"
              className="flex items-center gap-2 rounded-lg border-2 border-red-700 bg-red-50 px-3 py-2 text-sm font-semibold text-red-950"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{simError}</span>
            </div>
          )}

          {!simulation && !simError && (
            <div
              className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/70 p-4 text-xs text-slate-700"
              aria-live="polite"
            >
              Calculating live indoor PM2.5 and per-member inhalation impact...
            </div>
          )}

          {simulation && (
            <>
              {/* Before / After Indoor PM2.5 + Key Metrics */}
              <div className="vg-subcard rounded-xl border border-slate-300 bg-slate-50/70 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-900 sm:text-base">
                    Simulated Daily Exposure &amp; Emissions Impact
                  </h3>
                  <span className="vg-badge rounded-full border border-emerald-700 bg-emerald-50 px-2.5 py-0.5 font-mono text-xs font-extrabold text-emerald-900">
                    -{formatNumber(simulation.indoorReductionPct, 0)}% Indoor PM2.5
                    {isSimulating ? " · Updating" : ""}
                  </span>
                </div>

                {/* Visual Before / After Indoor PM2.5 Bars */}
                <div className="mt-3 space-y-2 text-xs font-semibold">
                  <div>
                    <div className="flex justify-between text-slate-800">
                      <span>Baseline Indoor PM2.5</span>
                      <span className="font-mono font-bold">
                        {formatNumber(simulation.indoorPm25BaselineUgM3, 1)} µg/m³
                      </span>
                    </div>
                    <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-amber-600"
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
                    <div className="flex justify-between text-slate-900">
                      <span>Mitigated Indoor PM2.5</span>
                      <span className="font-mono font-bold text-emerald-900">
                        {formatNumber(simulation.indoorPm25MitigatedUgM3, 1)} µg/m³
                      </span>
                    </div>
                    <div className="mt-1 h-3 w-full overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full rounded-full bg-emerald-700 transition-all"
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
                  <div className="vg-subcard vg-bento-card rounded-xl border border-slate-300 bg-white p-3">
                    <div className="vg-muted-text text-[11px] font-bold uppercase text-slate-700">
                      Dose Avoided
                    </div>
                    <div className="mt-1 font-mono text-lg font-black text-slate-900">
                      {formatNumber(simulation.impact.pm25DoseSavedUg, 0)} µg
                    </div>
                    <div className="text-[11px] text-slate-700">PM2.5 / day</div>
                  </div>

                  <div className="vg-subcard vg-bento-card rounded-xl border border-slate-300 bg-white p-3">
                    <div className="vg-muted-text text-[11px] font-bold uppercase text-slate-700">
                      Cigarette Equiv.
                    </div>
                    <div className="mt-1 font-mono text-lg font-black text-slate-900">
                      {formatNumber(simulation.impact.cigaretteEquivalentReduced, 1)}
                    </div>
                    <div className="text-[11px] text-slate-700">cigs / day avoided</div>
                  </div>

                  <div className="vg-subcard vg-bento-card rounded-xl border border-slate-300 bg-white p-3">
                    <div className="vg-muted-text text-[11px] font-bold uppercase text-slate-700">
                      CO2e Saved
                    </div>
                    <div className="mt-1 font-mono text-lg font-black text-emerald-900">
                      {formatNumber(simulation.impact.co2eSavedKg, 1)} kg
                    </div>
                    <div className="text-[11px] text-slate-700">weekly footprint</div>
                  </div>

                  <div className="vg-subcard vg-bento-card rounded-xl border border-slate-300 bg-white p-3">
                    <div className="vg-muted-text text-[11px] font-bold uppercase text-slate-700">
                      100-Home Scale
                    </div>
                    <div className="mt-1 font-mono text-lg font-black text-[#0B4F9C]">
                      {formatNumber(simulation.impact.community100HomesCo2eKg, 0)} kg
                    </div>
                    <div className="text-[11px] text-slate-700">
                      CO2e + {formatNumber(simulation.impact.community100HomesPm25SavedG, 0)}g PM2.5
                    </div>
                  </div>
                </div>

                {/* Berkeley Earth Explicit Scientific Caveat */}
                <p className="vg-subcard mt-3 flex items-start gap-1.5 rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-slate-800">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#0B4F9C]" aria-hidden="true" />
                  <span>{CIGARETTE_EQUIVALENT_CAVEAT}</span>
                </p>

                {/* Per-member dose breakdown */}
                {simulation.memberExposureBreakdown.length > 0 && (
                  <div
                    role="region"
                    tabIndex={0}
                    aria-label="Per-member daily PM2.5 inhalation dose table container"
                    className="mt-3 overflow-x-auto"
                  >
                    <table
                      aria-label="Per-member daily PM2.5 inhalation dose breakdown"
                      className="w-full border-collapse rounded-lg border border-slate-300 bg-white text-left text-xs"
                    >
                      <thead className="bg-slate-100 text-slate-900">
                        <tr>
                          <th scope="col" className="border-b border-slate-300 px-2.5 py-1.5 font-bold">
                            Member
                          </th>
                          <th scope="col" className="border-b border-slate-300 px-2.5 py-1.5 font-bold">
                            Sensitivity
                          </th>
                          <th scope="col" className="border-b border-slate-300 px-2.5 py-1.5 font-bold">
                            Baseline
                          </th>
                          <th scope="col" className="border-b border-slate-300 px-2.5 py-1.5 font-bold">
                            Mitigated
                          </th>
                          <th scope="col" className="border-b border-slate-300 px-2.5 py-1.5 font-bold">
                            Dose Saved
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {simulation.memberExposureBreakdown.map((row, idx) => (
                          <tr key={`${row.memberName}-${idx}`} className="border-b border-slate-200">
                            <td className="px-2.5 py-1.5 font-bold text-slate-900">
                              {row.memberName}
                            </td>
                            <td className="px-2.5 py-1.5 text-slate-800">
                              {SENSITIVITY_LABELS[row.sensitivity]}
                            </td>
                            <td className="px-2.5 py-1.5 font-mono text-slate-800">
                              {formatNumber(row.baselineDoseUg, 0)} µg
                            </td>
                            <td className="px-2.5 py-1.5 font-mono text-slate-900">
                              {formatNumber(row.mitigatedDoseUg, 0)} µg
                            </td>
                            <td className="px-2.5 py-1.5 font-mono font-bold text-emerald-900">
                              {formatNumber(row.doseSavedUg, 0)} µg
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Log Action Buttons */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-300 pt-3">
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
                    className="vg-primary-btn inline-flex items-center gap-1.5 rounded-lg bg-[#0B4F9C] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#083D7A] disabled:opacity-60 sm:text-sm"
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
                      className="vg-secondary-btn rounded-lg border border-slate-400 bg-white px-3 py-2 text-xs font-bold text-slate-900 hover:bg-slate-100"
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
                      className="vg-secondary-btn rounded-lg border border-slate-400 bg-white px-3 py-2 text-xs font-bold text-slate-900 hover:bg-slate-100"
                    >
                      + Log DIY Purifier
                    </button>
                  )}
                </div>

                {justLoggedMessage && (
                  <p
                    role="status"
                    className="mt-2.5 flex items-center gap-1.5 text-xs font-bold text-emerald-900"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    {justLoggedMessage}
                  </p>
                )}

                {logError && (
                  <div
                    role="alert"
                    className="mt-2.5 flex items-center gap-1.5 rounded border border-red-700 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-950"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{logError}</span>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Community Impact Tracker & Log Feed */}
          <div className="vg-subcard rounded-xl border border-slate-300 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900 sm:text-base">
                <Activity className="h-4 w-4 text-emerald-800" aria-hidden="true" />
                Community Impact Tracker (Persistent SQLite Log)
              </h3>
              {communitySummary && (
                <span className="font-mono text-xs font-bold text-slate-700">
                  {formatCountLabel(communitySummary.totalActionsLogged, "action")} ·{" "}
                  {formatCountLabel(communitySummary.activeHouseholds, "household")}
                </span>
              )}
            </div>

            {communitySummary ? (
              <>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div className="vg-subcard rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                    <span className="block text-slate-700">Total Dose Avoided</span>
                    <span className="font-mono text-sm font-extrabold text-slate-900">
                      {formatNumber(communitySummary.totalPm25DoseSavedUg, 0)} µg
                    </span>
                  </div>
                  <div className="vg-subcard rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                    <span className="block text-slate-700">Total CO2e Saved</span>
                    <span className="font-mono text-sm font-extrabold text-emerald-900">
                      {formatNumber(communitySummary.totalCo2eSavedKg, 1)} kg
                    </span>
                  </div>
                  <div className="vg-subcard rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                    <span className="block text-slate-700">Cigarette Equiv.</span>
                    <span className="font-mono text-sm font-extrabold text-slate-900">
                      {formatNumber(communitySummary.cigaretteEquivalentsAvoided, 1)}
                    </span>
                  </div>
                  <div className="vg-subcard rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                    <span className="block text-slate-700">100-Home Projection</span>
                    <span className="font-mono text-sm font-extrabold text-[#0B4F9C]">
                      {formatNumber(communitySummary.projected100HomesCo2eKg, 0)} kg
                    </span>
                  </div>
                </div>

                {communitySummary.recentActions.length > 0 ? (
                  <ul className="mt-3 divide-y divide-slate-200 rounded-lg border border-slate-200">
                    {communitySummary.recentActions.slice(0, 8).map((entry) => (
                      <li
                        key={entry.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-900">
                              {entry.title}
                            </span>
                            <span className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-800">
                              {ACTION_CATEGORY_LABELS[entry.category]}
                            </span>
                          </div>
                          <div className="vg-muted-text mt-0.5 font-mono text-[11px] text-slate-700">
                            -{formatNumber(entry.pm25DoseSavedUg, 0)} µg PM2.5 ·{" "}
                            -{formatNumber(entry.co2eSavedKg, 1)} kg CO2e ·{" "}
                            {formatObservedTime(entry.completedAtIso)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void onDeleteLog(entry.id)}
                          aria-label={`Delete action ${entry.title}`}
                          className="rounded p-1.5 text-slate-700 hover:bg-red-50 hover:text-red-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="vg-muted-text mt-3 text-xs text-slate-700">
                    No actions logged yet. Click &ldquo;Log This Choice to Tracker&rdquo;
                    above to record your first step.
                  </p>
                )}
              </>
            ) : (
              <p className="mt-2 text-xs text-slate-700">
                Loading community impact tracker...
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
