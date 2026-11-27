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
  SessionStatusResponse,
  UserSession,
} from "@/types/contracts";
import { getErrorMessage } from "@/utils";
import {
  ApiClientError,
  createProfile,
  deleteCommunityLog,
  deleteProfile,
  fetchAirQuality,
  fetchAuthSession,
  fetchCommunityLogs,
  fetchHealth,
  fetchProfiles,
  fetchRoutineState,
  generateSmogPlan,
  logCommunityAction,
  sendChatMessage,
  signOutSession,
  updateProfile,
} from "@/components/api";
import { TopUtilityBar } from "@/components/TopUtilityBar";
import { CommandPalette } from "@/components/CommandPalette";
import { AirQualityBanner } from "@/components/AirQualityBanner";
import { InteractiveSmogMap } from "@/components/InteractiveSmogMap";
import { ProfileManager } from "@/components/ProfileManager";
import { SmogActionPlanPanel } from "@/components/SmogActionPlanPanel";
import {
  ImpactSimulatorPanel,
  type SimulatorControls,
  type SimulatorPresetRequest,
} from "@/components/ImpactSimulatorPanel";
import { SmogCopilotChat } from "@/components/SmogCopilotChat";
import { AuthModal } from "@/components/AuthOnboardingPanel";
import { useAccessibilityPreferences } from "@/components/useAccessibilityPreferences";

const DASHBOARD_SECTION_PILLS: ReadonlyArray<{
  id: string;
  label: string;
}> = [
  { id: "aq-banner-section", label: "Live AQI" },
  { id: "extended-forecast-section", label: "Forecast & 10-Day" },
  { id: "astronomy-health-section", label: "Sun & Health" },
  { id: "radar-map-section", label: "Radar & Map" },
  { id: "family-profile-section", label: "Profiles" },
  { id: "smog-plan-section", label: "Action Plan" },
  { id: "impact-simulator-section", label: "Simulator" },
  { id: "copilot-chat-section", label: "AI Assistant" },
];

export function VayuGuardDashboard() {
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [session, setSession] = useState<SessionStatusResponse | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [activeJumpSection, setActiveJumpSection] = useState<string>("aq-banner-section");
  const [standard, setStandard] = useState<AqiStandard>(APP_CONFIG.defaultStandard);
  const { highContrast, seniorMode, toggleHighContrast, toggleSeniorMode } =
    useAccessibilityPreferences();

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

  const [externalPresetRequest, setExternalPresetRequest] =
    useState<SimulatorPresetRequest | null>(null);
  const presetNonceRef = useRef<number>(0);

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

  // Initial bootstrap: health, auth session, profiles, community logs, and initial city AQ
  useEffect(() => {
    let active = true;
    async function bootstrap() {
      const [healthResult, sessionResult, profilesResult, logsResult] =
        await Promise.allSettled([
          fetchHealth(),
          fetchAuthSession(),
          fetchProfiles(),
          fetchCommunityLogs(),
        ]);

      if (!active) return;

      if (healthResult.status === "fulfilled") {
        setHealth(healthResult.value);
      }
      if (sessionResult.status === "fulfilled") {
        setSession(sessionResult.value);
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

      try {
        const urlParams = new URLSearchParams(window.location.search);
        const queryCity = urlParams.get("city")?.trim();
        const queryStandard = urlParams.get("standard");
        if (queryCity) {
          initialCity = queryCity;
        }
        if (queryStandard === "US_EPA" || queryStandard === "INDIA_CPCB") {
          initialStandard = queryStandard;
          setStandard(queryStandard);
        }
      } catch {
        // Ignore query parsing issues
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

  const handleSearchCity = useCallback(
    (city: string) => {
      void loadAirQualityForCity(city, standard);
    },
    [loadAirQualityForCity, standard],
  );

  const handleSelectCoords = useCallback(
    (lat: number, lon: number) => {
      void loadAirQualityForCoords(lat, lon, standard);
    },
    [loadAirQualityForCoords, standard],
  );

  const handleUseCurrentLocation = useCallback(() => {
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
  }, [loadAirQualityForCoords, standard]);

  const handleChangeStandard = useCallback(
    (nextStandard: AqiStandard) => {
      if (nextStandard === standard) return;
      setStandard(nextStandard);
      if (report) {
        void loadAirQualityForCoords(report.lat, report.lon, nextStandard);
      } else {
        void loadAirQualityForCity(currentCity, nextStandard);
      }
    },
    [currentCity, loadAirQualityForCity, loadAirQualityForCoords, report, standard],
  );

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

  const handleGeneratePlan = useCallback(async () => {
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
  }, [activeProfile, report, standard]);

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

  const handleTestInSimulator = (
    label: string,
    patch: Partial<SimulatorControls>,
  ) => {
    presetNonceRef.current += 1;
    setExternalPresetRequest({
      nonce: presetNonceRef.current,
      label,
      patch,
    });
    const el = document.getElementById("impact-simulator-section");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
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

  const handleSignedIn = (user: UserSession) => {
    setSession((prev) => ({
      authenticated: true,
      user,
      googleOAuthConfigured: prev?.googleOAuthConfigured ?? false,
    }));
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
      // Keep UI resilient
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
        session={session}
        onSearchCity={handleSearchCity}
        onUseCurrentLocation={handleUseCurrentLocation}
        onChangeStandard={handleChangeStandard}
        onToggleHighContrast={toggleHighContrast}
        onToggleSeniorMode={toggleSeniorMode}
        onDismissError={() => setCityError(null)}
        onOpenSignIn={() => setAuthModalOpen(true)}
        onSignOut={() => void handleSignOut()}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
      />

      {/* Sticky Quick-Jump Segmented Section Pills */}
      <nav
        aria-label="Workspace section quick navigation"
        className="vg-glass-bar sticky top-0 z-20 border-b border-slate-200/90 shadow-2xs"
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
          <div
            role="region"
            tabIndex={0}
            aria-label="Workspace quick-jump pills"
            className="overflow-x-auto py-0.5"
          >
            <div className="vg-pill-track">
              {DASHBOARD_SECTION_PILLS.map((pill) => {
                const isActive = activeJumpSection === pill.id;
                return (
                  <a
                    key={pill.id}
                    href={`#${pill.id}`}
                    data-active={isActive ? "true" : "false"}
                    onClick={() => setActiveJumpSection(pill.id)}
                    className="vg-pill-item"
                  >
                    {pill.label}
                  </a>
                );
              })}
            </div>
          </div>
          {report && (
            <span className="vg-muted-text hidden shrink-0 font-mono text-xs font-bold text-slate-800 lg:inline">
              {report.city} · AQI {report.aqi}
            </span>
          )}
        </div>
      </nav>

      <main
        id="main-content"
        className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8"
      >
        <AirQualityBanner
          report={report}
          isLoading={isLoadingCity}
          seniorMode={seniorMode}
        />

        <InteractiveSmogMap
          report={report}
          profiles={profiles}
          isLoading={isLoadingCity}
          onSelectCoords={handleSelectCoords}
          onSelectCity={handleSearchCity}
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
          isLoggingAction={isLoggingAction}
          errorMessage={planError}
          seniorMode={seniorMode}
          onGeneratePlan={() => void handleGeneratePlan()}
          onLogAction={handleLogAction}
          onTestInSimulator={handleTestInSimulator}
        />

        <ImpactSimulatorPanel
          profile={activeProfile}
          ambientPm25={report ? report.pollutants.pm25 : null}
          communitySummary={communitySummary}
          isLogging={isLoggingAction}
          logError={logError}
          externalPresetRequest={externalPresetRequest}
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

      <CommandPalette
        open={commandPaletteOpen}
        onOpenChange={setCommandPaletteOpen}
        currentCity={currentCity}
        standard={standard}
        highContrast={highContrast}
        seniorMode={seniorMode}
        canGeneratePlan={Boolean(activeProfile && report && !isGeneratingPlan)}
        onSelectCity={handleSearchCity}
        onUseCurrentLocation={handleUseCurrentLocation}
        onChangeStandard={handleChangeStandard}
        onGeneratePlan={() => void handleGeneratePlan()}
        onToggleHighContrast={toggleHighContrast}
        onToggleSeniorMode={toggleSeniorMode}
      />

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
