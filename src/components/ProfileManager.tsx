"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  Check,
  Edit3,
  Home,
  Plus,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import type {
  AirQualityReport,
  AqiStandard,
  CommuteMode,
  HomeType,
  HouseholdMember,
  HouseholdProfile,
  HouseholdProfileInput,
  MemberSensitivity,
  StoveType,
  VentilationType,
} from "@/types/contracts";
import {
  COMMUTE_MODE_LABELS,
  HOME_TYPE_LABELS,
  SENSITIVITY_LABELS,
  STOVE_TYPE_LABELS,
  VENTILATION_TYPE_LABELS,
} from "@/components/types";

interface ProfileManagerProps {
  profiles: HouseholdProfile[];
  activeProfileId: string | null;
  currentReport: AirQualityReport | null;
  standard: AqiStandard;
  isSaving: boolean;
  errorMessage: string | null;
  onSelectProfile: (profileId: string) => void;
  onCreateProfile: (input: HouseholdProfileInput) => Promise<boolean>;
  onUpdateProfile: (
    id: string,
    input: HouseholdProfileInput,
  ) => Promise<boolean>;
  onDeleteProfile: (id: string) => Promise<void>;
}

function buildBlankDraft(
  report: AirQualityReport | null,
  standard: AqiStandard,
): HouseholdProfileInput {
  return {
    city: report?.city ?? "New Delhi",
    country: report?.country ?? "India",
    lat: report?.lat ?? 28.6139,
    lon: report?.lon ?? 77.209,
    homeType: "apartment",
    ventilationType: "natural_windows",
    hasHepaPurifier: false,
    hasCorsiRosenthal: false,
    stoveType: "lpg_gas",
    hasExhaustHood: true,
    commuteMode: "public_transit",
    commuteKmDaily: 12,
    usesIncense: false,
    usesCandles: false,
    aqiStandard: standard,
    members: [
      {
        name: "Household Member",
        ageYears: 35,
        sensitivity: "general",
        outdoorHoursDaily: 2,
      },
    ],
  };
}

function profileToDraft(profile: HouseholdProfile): HouseholdProfileInput {
  return {
    city: profile.city,
    country: profile.country,
    lat: profile.lat,
    lon: profile.lon,
    homeType: profile.homeType,
    ventilationType: profile.ventilationType,
    hasHepaPurifier: profile.hasHepaPurifier,
    hasCorsiRosenthal: profile.hasCorsiRosenthal,
    stoveType: profile.stoveType,
    hasExhaustHood: profile.hasExhaustHood,
    commuteMode: profile.commuteMode,
    commuteKmDaily: profile.commuteKmDaily,
    usesIncense: profile.usesIncense,
    usesCandles: profile.usesCandles,
    aqiStandard: profile.aqiStandard,
    members: profile.members.map((m) => ({
      id: m.id,
      name: m.name,
      ageYears: m.ageYears,
      sensitivity: m.sensitivity,
      outdoorHoursDaily: m.outdoorHoursDaily ?? 2,
      notes: m.notes,
    })),
  };
}

export function ProfileManager({
  profiles,
  activeProfileId,
  currentReport,
  standard,
  isSaving,
  errorMessage,
  onSelectProfile,
  onCreateProfile,
  onUpdateProfile,
  onDeleteProfile,
}: ProfileManagerProps) {
  const [editorMode, setEditorMode] = useState<"closed" | "create" | "edit">("closed");
  const [draft, setDraft] = useState<HouseholdProfileInput>(() =>
    buildBlankDraft(currentReport, standard),
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;

  const openCreateForm = () => {
    setValidationError(null);
    setDraft(buildBlankDraft(currentReport, standard));
    setEditorMode("create");
  };

  const openEditForm = () => {
    if (!activeProfile) return;
    setValidationError(null);
    setDraft(profileToDraft(activeProfile));
    setEditorMode("edit");
  };

  const handleUseCurrentCityCoords = () => {
    if (!currentReport) return;
    setDraft((prev) => ({
      ...prev,
      city: currentReport.city,
      country: currentReport.country,
      lat: currentReport.lat,
      lon: currentReport.lon,
      aqiStandard: standard,
    }));
  };

  const updateMember = (index: number, patch: Partial<HouseholdMember>) => {
    setDraft((prev) => ({
      ...prev,
      members: prev.members.map((member, idx) =>
        idx === index ? { ...member, ...patch } : member,
      ),
    }));
  };

  const addMember = () => {
    setDraft((prev) => ({
      ...prev,
      members: [
        ...prev.members,
        {
          name: `Member ${prev.members.length + 1}`,
          ageYears: 65,
          sensitivity: "elderly",
          outdoorHoursDaily: 1,
        },
      ],
    }));
  };

  const removeMember = (index: number) => {
    if (draft.members.length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      members: prev.members.filter((_, idx) => idx !== index),
    }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.city.trim() || !draft.country.trim()) {
      setValidationError("City and country are required.");
      return;
    }
    if (draft.members.some((m) => !m.name.trim())) {
      setValidationError("Every family member must have a name.");
      return;
    }
    setValidationError(null);

    const normalized: HouseholdProfileInput = {
      ...draft,
      city: draft.city.trim(),
      country: draft.country.trim(),
      members: draft.members.map((m) => ({
        ...m,
        name: m.name.trim(),
      })),
    };

    let success = false;
    if (editorMode === "create") {
      success = await onCreateProfile(normalized);
    } else if (editorMode === "edit" && activeProfile) {
      success = await onUpdateProfile(activeProfile.id, normalized);
    }

    if (success) {
      setEditorMode("closed");
    }
  };

  return (
    <section
      aria-labelledby="family-profile-heading"
      className="vg-card rounded-2xl border border-slate-300 bg-white p-5 shadow-xs sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2
            id="family-profile-heading"
            className="flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:text-xl"
          >
            <Users className="h-5 w-5 text-[#0B4F9C]" aria-hidden="true" />
            Family &amp; Community Household Profiles
          </h2>
          <p className="vg-muted-text text-xs text-slate-700 sm:text-sm">
            Tailor inhalation math, indoor air hacks, and Gemini plans to your exact
            home, stove, commute, and vulnerable family members.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateForm}
            className="vg-primary-btn inline-flex items-center gap-1.5 rounded-lg bg-[#0B4F9C] px-3.5 py-2 text-sm font-bold text-white transition hover:bg-[#083D7A]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Family Profile
          </button>
          {activeProfile && (
            <button
              type="button"
              onClick={openEditForm}
              className="vg-secondary-btn inline-flex items-center gap-1.5 rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm font-bold text-slate-900 transition hover:bg-slate-100"
            >
              <Edit3 className="h-4 w-4" aria-hidden="true" />
              Edit Active
            </button>
          )}
        </div>
      </div>

      {/* Saved household switcher */}
      {profiles.length > 0 && (
        <div
          className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
          role="group"
          aria-label="Saved household profiles"
        >
          {profiles.map((profile) => {
            const isSelected = activeProfile?.id === profile.id;
            return (
              <div
                key={profile.id}
                className={`vg-subcard flex items-start justify-between gap-2 rounded-xl border-2 p-3 transition ${
                  isSelected
                    ? "vg-profile-card-active border-[#0B4F9C] bg-blue-50/70"
                    : "border-slate-300 bg-white hover:border-slate-500"
                }`}
              >
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectProfile(profile.id)}
                  className="vg-profile-select-btn flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5 font-bold text-slate-900">
                    <Home className="h-4 w-4 shrink-0 text-[#0B4F9C]" aria-hidden="true" />
                    <span>
                      {profile.city}, {profile.country}
                    </span>
                    {isSelected && (
                      <span className="vg-profile-active-pill inline-flex items-center gap-0.5 rounded-full bg-[#0B4F9C] px-2 py-0.5 text-[10px] font-bold text-white">
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Active
                      </span>
                    )}
                  </div>
                  <div className="vg-muted-text mt-1 text-xs text-slate-700">
                    {HOME_TYPE_LABELS[profile.homeType]} ·{" "}
                    {profile.members.length} member
                    {profile.members.length === 1 ? "" : "s"} ·{" "}
                    {STOVE_TYPE_LABELS[profile.stoveType]}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {profile.members.map((member, idx) => (
                      <span
                        key={member.id ?? `${member.name}-${idx}`}
                        className="rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-800"
                      >
                        {member.name} ({SENSITIVITY_LABELS[member.sensitivity]})
                      </span>
                    ))}
                  </div>
                </button>
                {profiles.length > 1 && (
                  <button
                    type="button"
                    onClick={() => void onDeleteProfile(profile.id)}
                    aria-label={`Delete household profile for ${profile.city}`}
                    className="rounded-md p-1.5 text-slate-700 hover:bg-red-50 hover:text-red-800"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Active Household Quick Spec Strip */}
      {activeProfile && editorMode === "closed" && (
        <div className="vg-subcard mt-4 grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-4 sm:text-sm">
          <div>
            <span className="vg-muted-text block text-xs font-semibold text-slate-700">
              Ventilation &amp; Filtration
            </span>
            <span className="font-bold text-slate-900">
              {VENTILATION_TYPE_LABELS[activeProfile.ventilationType]}
              {activeProfile.hasHepaPurifier ? " + HEPA" : ""}
              {activeProfile.hasCorsiRosenthal ? " + Corsi-Rosenthal" : ""}
            </span>
          </div>
          <div>
            <span className="vg-muted-text block text-xs font-semibold text-slate-700">
              Cooking &amp; Exhaust
            </span>
            <span className="font-bold text-slate-900">
              {STOVE_TYPE_LABELS[activeProfile.stoveType]} (
              {activeProfile.hasExhaustHood ? "Exhaust Hood" : "No Exhaust Hood"})
            </span>
          </div>
          <div>
            <span className="vg-muted-text block text-xs font-semibold text-slate-700">
              Daily Commute
            </span>
            <span className="font-bold text-slate-900">
              {COMMUTE_MODE_LABELS[activeProfile.commuteMode]} ·{" "}
              {activeProfile.commuteKmDaily} km/day
            </span>
          </div>
          <div>
            <span className="vg-muted-text block text-xs font-semibold text-slate-700">
              Indoor Combustion
            </span>
            <span className="font-bold text-slate-900">
              {activeProfile.usesIncense || activeProfile.usesCandles
                ? [
                    activeProfile.usesIncense ? "Incense" : null,
                    activeProfile.usesCandles ? "Candles" : null,
                  ]
                    .filter(Boolean)
                    .join(" & ")
                : "Combustion-Free"}
            </span>
          </div>
        </div>
      )}

      {/* Create / Edit Profile Form */}
      {editorMode !== "closed" && (
        <form
          onSubmit={handleSubmit}
          aria-label={
            editorMode === "create"
              ? "Create new household profile"
              : "Edit active household profile"
          }
          className="vg-subcard mt-5 rounded-xl border-2 border-[#0B4F9C] bg-slate-50/70 p-4 sm:p-5"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-300 pb-3">
            <h3 className="text-base font-extrabold text-slate-900">
              {editorMode === "create"
                ? "Create New Family Profile"
                : "Edit Household Profile"}
            </h3>
            <div className="flex items-center gap-2">
              {currentReport && (
                <button
                  type="button"
                  onClick={handleUseCurrentCityCoords}
                  className="vg-secondary-btn rounded-lg border border-slate-400 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 hover:bg-slate-100"
                >
                  Auto-fill from {currentReport.city}
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditorMode("closed")}
                aria-label="Close household profile editor"
                className="rounded-lg p-1 text-slate-800 hover:bg-slate-200"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {(validationError || errorMessage) && (
            <div
              role="alert"
              className="mb-4 flex items-center gap-2 rounded-lg border-2 border-red-700 bg-red-50 px-3 py-2 text-sm font-semibold text-red-950"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{validationError ?? errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="profile-city"
                className="mb-1 block text-xs font-bold text-slate-800"
              >
                City
              </label>
              <input
                id="profile-city"
                type="text"
                required
                value={draft.city}
                onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                className="w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm font-medium text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="profile-country"
                className="mb-1 block text-xs font-bold text-slate-800"
              >
                Country
              </label>
              <input
                id="profile-country"
                type="text"
                required
                value={draft.country}
                onChange={(e) => setDraft({ ...draft, country: e.target.value })}
                className="w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm font-medium text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="profile-lat"
                className="mb-1 block text-xs font-bold text-slate-800"
              >
                Latitude
              </label>
              <input
                id="profile-lat"
                type="number"
                step="0.0001"
                min={-90}
                max={90}
                required
                value={draft.lat}
                onChange={(e) =>
                  setDraft({ ...draft, lat: Number(e.target.value) || 0 })
                }
                className="w-full rounded-lg border border-slate-400 bg-white px-3 py-2 font-mono text-sm font-medium text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="profile-lon"
                className="mb-1 block text-xs font-bold text-slate-800"
              >
                Longitude
              </label>
              <input
                id="profile-lon"
                type="number"
                step="0.0001"
                min={-180}
                max={180}
                required
                value={draft.lon}
                onChange={(e) =>
                  setDraft({ ...draft, lon: Number(e.target.value) || 0 })
                }
                className="w-full rounded-lg border border-slate-400 bg-white px-3 py-2 font-mono text-sm font-medium text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="profile-home-type"
                className="mb-1 block text-xs font-bold text-slate-800"
              >
                Home Type
              </label>
              <select
                id="profile-home-type"
                value={draft.homeType}
                onChange={(e) =>
                  setDraft({ ...draft, homeType: e.target.value as HomeType })
                }
                className="w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm font-medium text-slate-900"
              >
                {(Object.keys(HOME_TYPE_LABELS) as HomeType[]).map((key) => (
                  <option key={key} value={key}>
                    {HOME_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-ventilation"
                className="mb-1 block text-xs font-bold text-slate-800"
              >
                Ventilation
              </label>
              <select
                id="profile-ventilation"
                value={draft.ventilationType}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    ventilationType: e.target.value as VentilationType,
                  })
                }
                className="w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm font-medium text-slate-900"
              >
                {(Object.keys(VENTILATION_TYPE_LABELS) as VentilationType[]).map(
                  (key) => (
                    <option key={key} value={key}>
                      {VENTILATION_TYPE_LABELS[key]}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-stove"
                className="mb-1 block text-xs font-bold text-slate-800"
              >
                Primary Stove
              </label>
              <select
                id="profile-stove"
                value={draft.stoveType}
                onChange={(e) =>
                  setDraft({ ...draft, stoveType: e.target.value as StoveType })
                }
                className="w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm font-medium text-slate-900"
              >
                {(Object.keys(STOVE_TYPE_LABELS) as StoveType[]).map((key) => (
                  <option key={key} value={key}>
                    {STOVE_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-commute"
                className="mb-1 block text-xs font-bold text-slate-800"
              >
                Primary Commute
              </label>
              <select
                id="profile-commute"
                value={draft.commuteMode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    commuteMode: e.target.value as CommuteMode,
                  })
                }
                className="w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm font-medium text-slate-900"
              >
                {(Object.keys(COMMUTE_MODE_LABELS) as CommuteMode[]).map((key) => (
                  <option key={key} value={key}>
                    {COMMUTE_MODE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-commute-km"
                className="mb-1 block text-xs font-bold text-slate-800"
              >
                Daily Commute (km)
              </label>
              <input
                id="profile-commute-km"
                type="number"
                min={0}
                max={300}
                value={draft.commuteKmDaily}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    commuteKmDaily: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full rounded-lg border border-slate-400 bg-white px-3 py-2 font-mono text-sm font-medium text-slate-900"
              />
            </div>
          </div>

          {/* Household Equipment & Habits */}
          <fieldset className="mt-4 rounded-lg border border-slate-300 bg-white p-3">
            <legend className="px-1 text-xs font-bold text-slate-800">
              Filtration, Exhaust &amp; Indoor Combustion Habits
            </legend>
            <div className="flex flex-wrap gap-4 text-sm font-semibold text-slate-900">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.hasHepaPurifier}
                  onChange={(e) =>
                    setDraft({ ...draft, hasHepaPurifier: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0B4F9C]"
                />
                HEPA Air Purifier
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.hasCorsiRosenthal}
                  onChange={(e) =>
                    setDraft({ ...draft, hasCorsiRosenthal: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0B4F9C]"
                />
                Corsi-Rosenthal Box
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.hasExhaustHood}
                  onChange={(e) =>
                    setDraft({ ...draft, hasExhaustHood: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0B4F9C]"
                />
                Kitchen Exhaust Hood
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.usesIncense}
                  onChange={(e) =>
                    setDraft({ ...draft, usesIncense: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0B4F9C]"
                />
                Uses Incense
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.usesCandles}
                  onChange={(e) =>
                    setDraft({ ...draft, usesCandles: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0B4F9C]"
                />
                Uses Candles
              </label>
            </div>
          </fieldset>

          {/* Dynamic Family Members List */}
          <div className="mt-4">
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                Household Members ({draft.members.length})
              </h4>
              <button
                type="button"
                onClick={addMember}
                className="vg-secondary-btn inline-flex items-center gap-1 rounded-lg border border-slate-400 bg-white px-2.5 py-1 text-xs font-bold text-slate-900 hover:bg-slate-100"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Family Member
              </button>
            </div>

            <div className="space-y-2.5">
              {draft.members.map((member, index) => (
                <div
                  key={`draft-member-${index}`}
                  className="grid grid-cols-1 items-end gap-2.5 rounded-lg border border-slate-300 bg-white p-3 sm:grid-cols-12"
                >
                  <div className="sm:col-span-4">
                    <label
                      htmlFor={`member-name-${index}`}
                      className="mb-1 block text-xs font-bold text-slate-800"
                    >
                      Member Name
                    </label>
                    <input
                      id={`member-name-${index}`}
                      type="text"
                      required
                      value={member.name}
                      onChange={(e) =>
                        updateMember(index, { name: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-400 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor={`member-age-${index}`}
                      className="mb-1 block text-xs font-bold text-slate-800"
                    >
                      Age
                    </label>
                    <input
                      id={`member-age-${index}`}
                      type="number"
                      min={0}
                      max={120}
                      required
                      value={member.ageYears}
                      onChange={(e) =>
                        updateMember(index, {
                          ageYears: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full rounded-lg border border-slate-400 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-900"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor={`member-sensitivity-${index}`}
                      className="mb-1 block text-xs font-bold text-slate-800"
                    >
                      Sensitivity Group
                    </label>
                    <select
                      id={`member-sensitivity-${index}`}
                      value={member.sensitivity}
                      onChange={(e) =>
                        updateMember(index, {
                          sensitivity: e.target.value as MemberSensitivity,
                        })
                      }
                      className="w-full rounded-lg border border-slate-400 bg-white px-2.5 py-1.5 text-sm text-slate-900"
                    >
                      {(Object.keys(SENSITIVITY_LABELS) as MemberSensitivity[]).map(
                        (key) => (
                          <option key={key} value={key}>
                            {SENSITIVITY_LABELS[key]}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor={`member-outdoor-${index}`}
                      className="mb-1 block text-xs font-bold text-slate-800"
                    >
                      Outdoor hrs/day
                    </label>
                    <input
                      id={`member-outdoor-${index}`}
                      type="number"
                      min={0}
                      max={24}
                      step="0.5"
                      value={member.outdoorHoursDaily ?? 2}
                      onChange={(e) =>
                        updateMember(index, {
                          outdoorHoursDaily: Math.min(
                            24,
                            Math.max(0, Number(e.target.value) || 0),
                          ),
                        })
                      }
                      className="w-full rounded-lg border border-slate-400 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-900"
                    />
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      disabled={draft.members.length <= 1}
                      onClick={() => removeMember(index)}
                      aria-label={`Remove ${member.name}`}
                      className="rounded-lg border border-slate-300 p-2 text-slate-700 hover:bg-red-50 hover:text-red-800 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-5 flex flex-wrap justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setEditorMode("closed")}
              className="vg-secondary-btn rounded-lg border border-slate-400 bg-white px-4 py-2 text-sm font-bold text-slate-900 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="vg-primary-btn rounded-lg bg-[#0B4F9C] px-4 py-2 text-sm font-bold text-white hover:bg-[#083D7A] disabled:opacity-60"
            >
              {isSaving
                ? "Saving..."
                : editorMode === "create"
                  ? "Create Household Profile"
                  : "Save Profile Changes"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
