"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { APP_CONFIG } from "@/config/app.config";
import type {
  ActionLogInput,
  AirQualityReport,
  AqiStandard,
  ChatMessageRecord,
  CommunitySummary,
  GeneratedSmogPlan,
  HealthStatus,
  HouseholdProfile,
  HouseholdProfileInput,
  PromptTelemetry,
} from "@/types/contracts";
import { getErrorMessage } from "@/utils";
import {
  ApiClientError,
  createProfile,
  deleteCommunityLog,
  deleteProfile,
  fetchAirQuality,
  fetchCommunityLogs,
  fetchHealth,
  fetchProfiles,
  fetchRoutineState,
  generateSmogPlan,
  logCommunityAction,
  sendChatMessage,
  updateProfile,
} from "@/components/api";
import { TopUtilityBar } from "@/components/TopUtilityBar";
import { AirQualityBanner } from "@/components/AirQualityBanner";
import { ProfileManager } from "@/components/ProfileManager";
import { SmogActionPlanPanel } from "@/components/SmogActionPlanPanel";
import { ImpactSimulatorPanel } from "@/components/ImpactSimulatorPanel";
import { SmogCopilotChat } from "@/components/SmogCopilotChat";

export function VayuGuardDashboard() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [standard, setStandard] = useState<AqiStandard>(APP_CONFIG.defaultStandard);
  const [highContrast, setHighContrast] = useState<boolean>(false);
  const [seniorMode, setSeniorMode] = useState<boolean>(false);

  const [currentCity, setCurrentCity] = useState<string>(APP_CONFIG.defaultCity);
  const [report, setReport] = useState<AirQualityReport | null>(null);
  const [isLoadingCity, setIsLoadingCity] = useState<boolean>(true);
  const [cityError, setCityError] = useState<string | null>(null);

  const [profiles, setProfiles] = useState<HouseholdProfile[]>([]);
  const [activeProfileId, setActiveProfileId] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [plan, setPlan] = useState<GeneratedSmogPlan | null>(null);
  const [isGeneratingPlan, setIsGeneratingPlan] = useState<boolean>(false);
  const [planError, setPlanError] = useState<string | null>(null);

  const [communitySummary, setCommunitySummary] =
    useState<CommunitySummary | null>(null);
  const [isLoggingAction, setIsLoggingAction] = useState<boolean>(false);
  const [logError, setLogError] = useState<string | null>(null);

  const [chatMessages, setChatMessages] = useState<ChatMessageRecord[]>([]);
  const [chatFollowUps, setChatFollowUps] = useState<string[]>([]);
  const [chatTelemetry, setChatTelemetry] = useState<PromptTelemetry | null>(null);
  const [isSendingChat, setIsSendingChat] = useState<boolean>(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const airQualityReqIdRef = useRef<number>(0);

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;

  const loadAirQualityForCity = useCallback(
    async (cityName: string, targetStandard: AqiStandard) => {
      const reqId = ++airQualityReqIdRef.current;
      setIsLoadingCity(true);
      setCityError(null);
      try {
        const nextReport = await fetchAirQuality({
          city: cityName,
          standard: targetStandard,
        });
        if (reqId !== airQualityReqIdRef.current) return;
        setReport(nextReport);
        setCurrentCity(nextReport.city);
      } catch (err) {
        if (reqId !== airQualityReqIdRef.current) return;
        const message =
          err instanceof ApiClientError
            ? err.message
            : "Unable to load air quality data for that city.";
        setCityError(message);
      } finally {
        if (reqId === airQualityReqIdRef.current) {
          setIsLoadingCity(false);
        }
      }
    },
    [],
  );

  const loadAirQualityForCoords = useCallback(
    async (lat: number, lon: number, targetStandard: AqiStandard) => {
      const reqId = ++airQualityReqIdRef.current;
      setIsLoadingCity(true);
      setCityError(null);
      try {
        const nextReport = await fetchAirQuality({
          lat,
          lon,
          standard: targetStandard,
        });
        if (reqId !== airQualityReqIdRef.current) return;
        setReport(nextReport);
        setCurrentCity(nextReport.city);
      } catch (err) {
        if (reqId !== airQualityReqIdRef.current) return;
        const message =
          err instanceof ApiClientError
            ? err.message
            : "Unable to load air quality data for your coordinates.";
        setCityError(message);
      } finally {
        if (reqId === airQualityReqIdRef.current) {
          setIsLoadingCity(false);
        }
      }
    },
    [],
  );

  // Initial bootstrap: health, profiles, community logs, and initial city AQ
  useEffect(() => {
    let active = true;
    async function bootstrap() {
      const [healthResult, profilesResult, logsResult] = await Promise.allSettled([
        fetchHealth(),
        fetchProfiles(),
        fetchCommunityLogs(),
      ]);

      if (!active) return;

      if (healthResult.status === "fulfilled") {
        setHealth(healthResult.value);
      }

      let initialCity: string = APP_CONFIG.defaultCity;
      let initialStandard: AqiStandard = APP_CONFIG.defaultStandard;

      if (profilesResult.status === "fulfilled") {
        const list = profilesResult.value;
        setProfiles(list);
        let savedId: string | null = null;
        try {
          savedId = window.localStorage.getItem(APP_CONFIG.storageKeys.activeProfileId);
        } catch {
          savedId = null;
        }
        const preferred =
          (savedId ? list.find((item) => item.id === savedId) : undefined) ??
          list[0];
        if (preferred) {
          setActiveProfileId(preferred.id);
          initialCity = preferred.city;
          if (preferred.aqiStandard) {
            initialStandard = preferred.aqiStandard;
            setStandard(preferred.aqiStandard);
          }
        }
      }

      if (logsResult.status === "fulfilled") {
        setCommunitySummary(logsResult.value);
      }

      await loadAirQualityForCity(initialCity, initialStandard);
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, [loadAirQualityForCity]);

  // Load saved routine + chat history when activeProfileId changes
  useEffect(() => {
    if (!activeProfileId) return;
    let active = true;
    async function loadProfileState(id: string) {
      try {
        const state = await fetchRoutineState(id);
        if (!active) return;
        setPlan(state.plan);
        setChatMessages(state.history);
        setChatFollowUps([]);
        setPlanError(null);
        setChatError(null);
      } catch {
        // Non-blocking if profile has no stored routine yet
      }
    }
    void loadProfileState(activeProfileId);
    return () => {
      active = false;
    };
  }, [activeProfileId]);

  const handleSearchCity = (city: string) => {
    void loadAirQualityForCity(city, standard);
  };

  const handleUseCurrentLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setCityError("Browser geolocation is unavailable in this environment.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void loadAirQualityForCoords(
          pos.coords.latitude,
          pos.coords.longitude,
          standard,
        );
      },
      () => {
        setCityError(
          "Location access was denied or unavailable. Please search a city by name.",
        );
      },
      { timeout: APP_CONFIG.timings.geolocationTimeoutMs },
    );
  };

  const handleChangeStandard = (nextStandard: AqiStandard) => {
    if (nextStandard === standard) return;
    setStandard(nextStandard);
    if (report) {
      void loadAirQualityForCoords(report.lat, report.lon, nextStandard);
    } else {
      void loadAirQualityForCity(currentCity, nextStandard);
    }
  };

  const persistActiveProfileId = useCallback((id: string | null) => {
    setActiveProfileId(id);
    try {
      if (id) {
        window.localStorage.setItem(APP_CONFIG.storageKeys.activeProfileId, id);
      } else {
        window.localStorage.removeItem(APP_CONFIG.storageKeys.activeProfileId);
      }
    } catch {
      // Ignore storage access errors in restricted browsers
    }
  }, []);

  const handleSelectProfile = (profileId: string) => {
    persistActiveProfileId(profileId);
    const chosen = profiles.find((p) => p.id === profileId);
    if (chosen) {
      void loadAirQualityForCity(chosen.city, standard);
    }
  };

  const handleCreateProfile = async (
    input: HouseholdProfileInput,
  ): Promise<boolean> => {
    setIsSavingProfile(true);
    setProfileError(null);
    try {
      const created = await createProfile(input);
      setProfiles((prev) => [created, ...prev]);
      persistActiveProfileId(created.id);
      setPlan(null);
      setChatMessages([]);
      return true;
    } catch (err) {
      setProfileError(getErrorMessage(err, "Failed to save new profile."));
      return false;
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleUpdateProfile = async (
    id: string,
    input: HouseholdProfileInput,
  ): Promise<boolean> => {
    setIsSavingProfile(true);
    setProfileError(null);
    try {
      const updated = await updateProfile(id, input);
      setProfiles((prev) => prev.map((p) => (p.id === id ? updated : p)));
      return true;
    } catch (err) {
      setProfileError(getErrorMessage(err, "Failed to update profile."));
      return false;
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleDeleteProfile = async (id: string) => {
    setProfileError(null);
    try {
      await deleteProfile(id);
      setProfiles((prev) => {
        const remaining = prev.filter((p) => p.id !== id);
        if (activeProfileId === id) {
          persistActiveProfileId(remaining[0]?.id ?? null);
        }
        return remaining;
      });
    } catch (err) {
      setProfileError(getErrorMessage(err, "Failed to delete profile."));
    }
  };

  const handleGeneratePlan = async () => {
    if (!activeProfile || !report) return;
    setIsGeneratingPlan(true);
    setPlanError(null);
    try {
      const res = await generateSmogPlan({
        profileId: activeProfile.id,
        standard,
        city: report.city,
        lat: report.lat,
        lon: report.lon,
      });
      setPlan(res.plan);
      setReport(res.airQuality);
    } catch (err) {
      setPlanError(getErrorMessage(err, "Failed to generate smog plan."));
    } finally {
      setIsGeneratingPlan(false);
    }
  };

  const handleLogAction = async (input: ActionLogInput): Promise<boolean> => {
    setIsLoggingAction(true);
    setLogError(null);
    try {
      const res = await logCommunityAction(input);
      setCommunitySummary(res.summary);
      return true;
    } catch (err) {
      setLogError(getErrorMessage(err, "Failed to log action."));
      return false;
    } finally {
      setIsLoggingAction(false);
    }
  };

  const handleDeleteLog = async (id: string) => {
    setLogError(null);
    try {
      const res = await deleteCommunityLog(id);
      setCommunitySummary(res.summary);
    } catch (err) {
      setLogError(getErrorMessage(err, "Failed to delete log entry."));
    }
  };

  const handleSendChat = async (message: string) => {
    if (!activeProfile) return;
    setIsSendingChat(true);
    setChatError(null);
    try {
      const res = await sendChatMessage({
        profileId: activeProfile.id,
        message,
        aqiStandard: standard,
      });
      setChatMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
      setChatFollowUps(res.suggestedFollowUps);
      setChatTelemetry(res.telemetry);
    } catch (err) {
      setChatError(getErrorMessage(err, "Unable to reach VayuGuard assistant."));
    } finally {
      setIsSendingChat(false);
    }
  };

  return (
    <div
      data-contrast={highContrast ? "high" : "standard"}
      data-senior={seniorMode ? "true" : "false"}
      className="vg-root vg-command-bg min-h-screen text-slate-900"
    >
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <TopUtilityBar
        currentCity={currentCity}
        standard={standard}
        highContrast={highContrast}
        seniorMode={seniorMode}
        isLoadingCity={isLoadingCity}
        cityError={cityError}
        health={health}
        onSearchCity={handleSearchCity}
        onUseCurrentLocation={handleUseCurrentLocation}
        onChangeStandard={handleChangeStandard}
        onToggleHighContrast={() => setHighContrast((prev) => !prev)}
        onToggleSeniorMode={() => setSeniorMode((prev) => !prev)}
        onDismissError={() => setCityError(null)}
      />

      <main
        id="main-content"
        className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8"
      >
        <AirQualityBanner
          report={report}
          isLoading={isLoadingCity}
          seniorMode={seniorMode}
        />

        <ProfileManager
          profiles={profiles}
          activeProfileId={activeProfileId}
          currentReport={report}
          standard={standard}
          isSaving={isSavingProfile}
          errorMessage={profileError}
          onSelectProfile={handleSelectProfile}
          onCreateProfile={handleCreateProfile}
          onUpdateProfile={handleUpdateProfile}
          onDeleteProfile={handleDeleteProfile}
        />

        <SmogActionPlanPanel
          profile={activeProfile}
          report={report}
          plan={plan}
          isGenerating={isGeneratingPlan}
          errorMessage={planError}
          seniorMode={seniorMode}
          onGeneratePlan={() => void handleGeneratePlan()}
        />

        <ImpactSimulatorPanel
          profile={activeProfile}
          ambientPm25={report ? report.pollutants.pm25 : null}
          communitySummary={communitySummary}
          isLogging={isLoggingAction}
          logError={logError}
          onLogAction={handleLogAction}
          onDeleteLog={handleDeleteLog}
        />

        <SmogCopilotChat
          profile={activeProfile}
          report={report}
          messages={chatMessages}
          followUps={chatFollowUps}
          lastTelemetry={chatTelemetry}
          isSending={isSendingChat}
          errorMessage={chatError}
          onSendMessage={handleSendChat}
        />
      </main>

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
