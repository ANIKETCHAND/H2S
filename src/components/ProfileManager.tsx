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
  buildBlankProfileDraft,
  formatCountLabel,
  profileToProfileInput,
} from "@/utils";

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
    buildBlankProfileDraft(currentReport, standard),
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;

  const openCreateForm = () => {
    setValidationError(null);
    setDraft(buildBlankProfileDraft(currentReport, standard));
    setEditorMode("create");
  };

  const openEditForm = () => {
    if (!activeProfile) return;
    setValidationError(null);
    setDraft(profileToProfileInput(activeProfile));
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
    if (
      !Number.isFinite(draft.lat) ||
      draft.lat < -90 ||
      draft.lat > 90 ||
      !Number.isFinite(draft.lon) ||
      draft.lon < -180 ||
      draft.lon > 180
    ) {
      setValidationError("Latitude must be in [-90, 90] and longitude in [-180, 180].");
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
      commuteKmDaily: Math.min(300, Math.max(0, Number.isFinite(draft.commuteKmDaily) ? draft.commuteKmDaily : 0)),
      members: draft.members.map((m) => ({
        ...m,
        name: m.name.trim(),
        ageYears: Math.min(120, Math.max(0, Math.round(Number.isFinite(m.ageYears) ? m.ageYears : 0))),
        outdoorHoursDaily:
          m.outdoorHoursDaily !== undefined
            ? Math.min(24, Math.max(0, Number.isFinite(m.outdoorHoursDaily) ? m.outdoorHoursDaily : 0))
            : undefined,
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
      id="family-profile-section"
      aria-labelledby="family-profile-heading"
      className="atmos-card scroll-mt-16 p-5 sm:p-7"
    >
      <div className="atmos-divider flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h2
            id="family-profile-heading"
            className="atmos-ink flex items-center gap-2 text-lg font-extrabold tracking-tight sm:text-xl"
          >
            <Users className="h-5 w-5 shrink-0" aria-hidden="true" />
            Family &amp; Community Household Profiles
          </h2>
          <p className="atmos-muted mt-1 text-xs sm:text-sm">
            Configure home, stove, filtration, and vulnerable members.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openCreateForm}
            className="atmos-primary-btn px-4 py-2 text-sm"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Family Profile
          </button>
          {activeProfile && (
            <button
              type="button"
              onClick={openEditForm}
              className="atmos-secondary-btn px-3.5 py-2 text-sm"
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
          className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
          role="group"
          aria-label="Saved household profiles"
        >
          {profiles.map((profile) => {
            const isSelected = activeProfile?.id === profile.id;
            return (
              <div
                key={profile.id}
                className={`atmos-card-soft flex items-start justify-between gap-2 p-4 transition ${
                  isSelected
                    ? "vg-profile-card-active border-white/80 bg-white/15 ring-1 ring-white/40 shadow-[0_10px_28px_-12px_rgba(4,10,24,0.5)]"
                    : "hover:border-white/35 hover:bg-white/10"
                }`}
              >
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onSelectProfile(profile.id)}
                  className="vg-profile-select-btn min-w-0 flex-1 text-left"
                >
                  <div className="atmos-ink flex flex-wrap items-center gap-1.5 font-bold">
                    <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>
                      {profile.city}, {profile.country}
                    </span>
                    {isSelected && (
                      <span className="vg-profile-active-pill inline-flex items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-[10px] font-extrabold text-slate-900 shadow-xs">
                        <Check className="h-3 w-3" aria-hidden="true" />
                        Active
                      </span>
                    )}
                  </div>
                  <div className="atmos-muted mt-1.5 text-xs">
                    {HOME_TYPE_LABELS[profile.homeType]} ·{" "}
                    {formatCountLabel(profile.members.length, "member")} ·{" "}
                    {STOVE_TYPE_LABELS[profile.stoveType]}
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {profile.members.map((member, idx) => (
                      <span
                        key={member.id ?? `${member.name}-${idx}`}
                        className="atmos-hc-solid rounded-full border border-white/25 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-white"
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
                    className="atmos-pill shrink-0 p-2 hover:border-rose-300/70 hover:bg-rose-950/60"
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
        <div className="atmos-card-soft mt-4 grid grid-cols-2 gap-3.5 p-4 text-xs sm:grid-cols-4 sm:text-sm">
          <div>
            <span className="atmos-muted block text-[11px] font-semibold uppercase tracking-wide">
              Ventilation &amp; Filtration
            </span>
            <span className="atmos-ink mt-0.5 block font-bold">
              {VENTILATION_TYPE_LABELS[activeProfile.ventilationType]}
              {activeProfile.hasHepaPurifier ? " + HEPA" : ""}
              {activeProfile.hasCorsiRosenthal ? " + Corsi-Rosenthal" : ""}
            </span>
          </div>
          <div>
            <span className="atmos-muted block text-[11px] font-semibold uppercase tracking-wide">
              Cooking &amp; Exhaust
            </span>
            <span className="atmos-ink mt-0.5 block font-bold">
              {STOVE_TYPE_LABELS[activeProfile.stoveType]} (
              {activeProfile.hasExhaustHood ? "Exhaust Hood" : "No Exhaust Hood"})
            </span>
          </div>
          <div>
            <span className="atmos-muted block text-[11px] font-semibold uppercase tracking-wide">
              Daily Commute
            </span>
            <span className="atmos-ink mt-0.5 block font-bold">
              {COMMUTE_MODE_LABELS[activeProfile.commuteMode]} ·{" "}
              {activeProfile.commuteKmDaily} km/day
            </span>
          </div>
          <div>
            <span className="atmos-muted block text-[11px] font-semibold uppercase tracking-wide">
              Indoor Combustion
            </span>
            <span className="atmos-ink mt-0.5 block font-bold">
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
          className="atmos-card-soft mt-5 border border-white/35 p-4 sm:p-5"
        >
          <div className="atmos-divider mb-4 flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <h3 className="atmos-ink text-base font-extrabold">
              {editorMode === "create"
                ? "Create New Family Profile"
                : "Edit Household Profile"}
            </h3>
            <div className="flex items-center gap-2">
              {currentReport && (
                <button
                  type="button"
                  onClick={handleUseCurrentCityCoords}
                  className="atmos-secondary-btn px-3 py-1.5 text-xs"
                >
                  Auto-fill from {currentReport.city}
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditorMode("closed")}
                aria-label="Close household profile editor"
                className="atmos-pill p-1.5"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {(validationError || errorMessage) && (
            <div
              role="alert"
              className="atmos-hc-alert mb-4 flex items-center gap-2 rounded-2xl border border-rose-300/60 bg-rose-950/85 px-3.5 py-2.5 text-sm font-semibold text-white backdrop-blur-md"
            >
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{validationError ?? errorMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="profile-city"
                className="atmos-ink mb-1.5 block text-xs font-bold"
              >
                City
              </label>
              <input
                id="profile-city"
                type="text"
                required
                value={draft.city}
                onChange={(e) => setDraft({ ...draft, city: e.target.value })}
                className="atmos-input w-full rounded-xl px-3 py-2 text-sm font-medium"
              />
            </div>

            <div>
              <label
                htmlFor="profile-country"
                className="atmos-ink mb-1.5 block text-xs font-bold"
              >
                Country
              </label>
              <input
                id="profile-country"
                type="text"
                required
                value={draft.country}
                onChange={(e) => setDraft({ ...draft, country: e.target.value })}
                className="atmos-input w-full rounded-xl px-3 py-2 text-sm font-medium"
              />
            </div>

            <div>
              <label
                htmlFor="profile-lat"
                className="atmos-ink mb-1.5 block text-xs font-bold"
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
                className="atmos-input w-full rounded-xl px-3 py-2 font-mono text-sm font-medium"
              />
            </div>

            <div>
              <label
                htmlFor="profile-lon"
                className="atmos-ink mb-1.5 block text-xs font-bold"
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
                className="atmos-input w-full rounded-xl px-3 py-2 font-mono text-sm font-medium"
              />
            </div>

            <div>
              <label
                htmlFor="profile-home-type"
                className="atmos-ink mb-1.5 block text-xs font-bold"
              >
                Home Type
              </label>
              <select
                id="profile-home-type"
                value={draft.homeType}
                onChange={(e) =>
                  setDraft({ ...draft, homeType: e.target.value as HomeType })
                }
                className="atmos-input w-full rounded-xl px-3 py-2 text-sm font-medium"
              >
                {(Object.keys(HOME_TYPE_LABELS) as HomeType[]).map((key) => (
                  <option key={key} value={key} className="bg-slate-900 text-white">
                    {HOME_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-ventilation"
                className="atmos-ink mb-1.5 block text-xs font-bold"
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
                className="atmos-input w-full rounded-xl px-3 py-2 text-sm font-medium"
              >
                {(Object.keys(VENTILATION_TYPE_LABELS) as VentilationType[]).map(
                  (key) => (
                    <option key={key} value={key} className="bg-slate-900 text-white">
                      {VENTILATION_TYPE_LABELS[key]}
                    </option>
                  ),
                )}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-stove"
                className="atmos-ink mb-1.5 block text-xs font-bold"
              >
                Primary Stove
              </label>
              <select
                id="profile-stove"
                value={draft.stoveType}
                onChange={(e) =>
                  setDraft({ ...draft, stoveType: e.target.value as StoveType })
                }
                className="atmos-input w-full rounded-xl px-3 py-2 text-sm font-medium"
              >
                {(Object.keys(STOVE_TYPE_LABELS) as StoveType[]).map((key) => (
                  <option key={key} value={key} className="bg-slate-900 text-white">
                    {STOVE_TYPE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-commute"
                className="atmos-ink mb-1.5 block text-xs font-bold"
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
                className="atmos-input w-full rounded-xl px-3 py-2 text-sm font-medium"
              >
                {(Object.keys(COMMUTE_MODE_LABELS) as CommuteMode[]).map((key) => (
                  <option key={key} value={key} className="bg-slate-900 text-white">
                    {COMMUTE_MODE_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-commute-km"
                className="atmos-ink mb-1.5 block text-xs font-bold"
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
                className="atmos-input w-full rounded-xl px-3 py-2 font-mono text-sm font-medium"
              />
            </div>
          </div>

          {/* Household Equipment & Habits */}
          <fieldset className="atmos-card-soft mt-4 p-3.5">
            <legend className="atmos-ink px-1.5 text-xs font-bold">
              Filtration, Exhaust &amp; Indoor Combustion Habits
            </legend>
            <div className="mt-1 flex flex-wrap gap-4 text-sm font-semibold">
              <label className="atmos-ink inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.hasHepaPurifier}
                  onChange={(e) =>
                    setDraft({ ...draft, hasHepaPurifier: e.target.checked })
                  }
                  className="h-4 w-4 accent-sky-400"
                />
                HEPA Air Purifier
              </label>
              <label className="atmos-ink inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.hasCorsiRosenthal}
                  onChange={(e) =>
                    setDraft({ ...draft, hasCorsiRosenthal: e.target.checked })
                  }
                  className="h-4 w-4 accent-sky-400"
                />
                Corsi-Rosenthal Box
              </label>
              <label className="atmos-ink inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.hasExhaustHood}
                  onChange={(e) =>
                    setDraft({ ...draft, hasExhaustHood: e.target.checked })
                  }
                  className="h-4 w-4 accent-sky-400"
                />
                Kitchen Exhaust Hood
              </label>
              <label className="atmos-ink inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.usesIncense}
                  onChange={(e) =>
                    setDraft({ ...draft, usesIncense: e.target.checked })
                  }
                  className="h-4 w-4 accent-sky-400"
                />
                Uses Incense
              </label>
              <label className="atmos-ink inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft.usesCandles}
                  onChange={(e) =>
                    setDraft({ ...draft, usesCandles: e.target.checked })
                  }
                  className="h-4 w-4 accent-sky-400"
                />
                Uses Candles
              </label>
            </div>
          </fieldset>

          {/* Dynamic Family Members List */}
          <div className="mt-4">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h4 className="atmos-ink text-sm font-bold">
                Household Members ({draft.members.length})
              </h4>
              <button
                type="button"
                onClick={addMember}
                className="atmos-secondary-btn px-3 py-1.5 text-xs"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Family Member
              </button>
            </div>

            <div className="space-y-2.5">
              {draft.members.map((member, index) => (
                <div
                  key={`draft-member-${index}`}
                  className="atmos-card-soft grid grid-cols-1 items-end gap-2.5 p-3.5 sm:grid-cols-12"
                >
                  <div className="sm:col-span-4">
                    <label
                      htmlFor={`member-name-${index}`}
                      className="atmos-ink mb-1 block text-xs font-bold"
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
                      className="atmos-input w-full rounded-xl px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor={`member-age-${index}`}
                      className="atmos-ink mb-1 block text-xs font-bold"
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
                      className="atmos-input w-full rounded-xl px-2.5 py-1.5 font-mono text-sm"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label
                      htmlFor={`member-sensitivity-${index}`}
                      className="atmos-ink mb-1 block text-xs font-bold"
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
                      className="atmos-input w-full rounded-xl px-2.5 py-1.5 text-sm"
                    >
                      {(Object.keys(SENSITIVITY_LABELS) as MemberSensitivity[]).map(
                        (key) => (
                          <option key={key} value={key} className="bg-slate-900 text-white">
                            {SENSITIVITY_LABELS[key]}
                          </option>
                        ),
                      )}
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label
                      htmlFor={`member-outdoor-${index}`}
                      className="atmos-ink mb-1 block text-xs font-bold"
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
                      className="atmos-input w-full rounded-xl px-2.5 py-1.5 font-mono text-sm"
                    />
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      disabled={draft.members.length <= 1}
                      onClick={() => removeMember(index)}
                      aria-label={`Remove ${member.name}`}
                      className="atmos-pill p-2 hover:border-rose-300/70 hover:bg-rose-950/60 disabled:cursor-not-allowed disabled:opacity-40"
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
              className="atmos-secondary-btn px-4 py-2 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="atmos-primary-btn px-5 py-2 text-sm disabled:opacity-60"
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
