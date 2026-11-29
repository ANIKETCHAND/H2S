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
  HouseholdProfile,
  HouseholdProfileInput,
  PromptTelemetry,
  SessionStatusResponse,
  UserSession,
} from "@/types/contracts";
import {
  getErrorMessage,
  resolveAtmosphereToneFromReport,
  scrollToElementById,
} from "@/utils";
import {
  ApiClientError,
  createProfile,
  deleteCommunityLog,
  deleteProfile,
  fetchAirQuality,
  fetchAuthSession,
  fetchCommunityLogs,
  fetchHealthStatus,
  fetchProfiles,
  fetchRoutineState,
  generateSmogPlan,
  logCommunityAction,
  sendChatMessage,
  signOutSession,
  updateProfile,
} from "@/components/api";
import { AtmosphereBackdrop } from "@/components/AtmosphereBackdrop";
import { TopUtilityBar } from "@/components/TopUtilityBar";
import { CommandPalette } from "@/components/CommandPalette";
import { AirQualityBanner } from "@/components/AirQualityBanner";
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

export function VayuGuardDashboard() {
  const [session, setSession] = useState<SessionStatusResponse | null>(null);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [chatDrawerOpen, setChatDrawerOpen] = useState<boolean>(false);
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
  const [profileLoadError, setProfileLoadError] = useState<string | null>(null);

  const [plan, setPlan] = useState<GeneratedSmogPlan | null>(null);
  const [isGeneratingPlan, setIsGeneratingPlan] = useState<boolean>(false);
  const [planError, setPlanError] = useState<string | null>(null);

  const [communitySummary, setCommunitySummary] =
    useState<CommunitySummary | null>(null);
  const [communityLoadError, setCommunityLoadError] = useState<string | null>(null);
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
  const skipNextRoutineFetchForIdRef = useRef<string | null>(null);

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) ?? profiles[0] ?? null;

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

  const resetActiveProfileDerivedState = useCallback(() => {
    setPlan(null);
    setChatMessages([]);
    setChatFollowUps([]);
    setChatTelemetry(null);
    setPlanError(null);
    setChatError(null);
  }, []);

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

  const loadCommunityLogs = useCallback(async () => {
    setCommunityLoadError(null);
    try {
      const summary = await fetchCommunityLogs();
      setCommunitySummary(summary);
    } catch (err) {
      setCommunityLoadError(
        getErrorMessage(err, "Unable to load community impact tracker."),
      );
    }
  }, []);

  const applyResolvedProfiles = useCallback(
    (list: HouseholdProfile[]) => {
      setProfiles(list);
      setProfileLoadError(null);
      let savedId: string | null = null;
      try {
        savedId = window.localStorage.getItem(APP_CONFIG.storageKeys.activeProfileId);
      } catch {
        savedId = null;
      }
      const preferred =
        (savedId ? list.find((item) => item.id === savedId) : undefined) ?? list[0];
      if (preferred) {
        setActiveProfileId(preferred.id);
      }
      return preferred ?? null;
    },
    [],
  );

  const loadProfilesWithRetry = useCallback(async () => {
    setProfileLoadError(null);
    try {
      const list = await fetchProfiles();
      const preferred = applyResolvedProfiles(list);
      if (preferred) {
        const nextStandard = preferred.aqiStandard ?? standard;
        if (preferred.aqiStandard) {
          setStandard(preferred.aqiStandard);
        }
        void loadAirQualityForCity(preferred.city, nextStandard);
      }
    } catch (err) {
      setProfileLoadError(
        getErrorMessage(err, "Unable to load household profiles."),
      );
    }
  }, [applyResolvedProfiles, loadAirQualityForCity, standard]);

  // Parallel bootstrap: auth, profiles, logs, health, and immediate URL-city AQ when specified
  useEffect(() => {
    let active = true;

    let queryCity: string | undefined;
    let queryStandard: AqiStandard | undefined;
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const rawCity = urlParams.get("city")?.trim();
      const rawStandard = urlParams.get("standard");
      if (rawCity) queryCity = rawCity;
      if (rawStandard === "US_EPA" || rawStandard === "INDIA_CPCB") {
        queryStandard = rawStandard;
      }
    } catch {
      // Ignore query parsing issues
    }

    const urlHasFullAqTarget = Boolean(queryCity && queryStandard);
    if (urlHasFullAqTarget && queryCity && queryStandard) {
      const targetStd = queryStandard;
      void Promise.resolve().then(() => {
        if (!active) return;
        setStandard(targetStd);
        void loadAirQualityForCity(queryCity, targetStd);
      });
    }

    fetchAuthSession()
      .then((res) => {
        if (active) setSession(res);
      })
      .catch(() => {
        if (active) {
          setSession({ authenticated: false, user: null });
        }
      });

    fetchHealthStatus()
      .then((res) => {
        if (active) setAiConfigured(res.aiConfigured);
      })
      .catch(() => {
        // Non-blocking
      });

    fetchCommunityLogs()
      .then((summary) => {
        if (active) {
          setCommunitySummary(summary);
          setCommunityLoadError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setCommunityLoadError(
            getErrorMessage(err, "Unable to load community impact tracker."),
          );
        }
      });

    fetchProfiles()
      .then((list) => {
        if (!active) return;
        const preferred = applyResolvedProfiles(list);
        if (!urlHasFullAqTarget) {
          const initialCity = queryCity ?? preferred?.city ?? APP_CONFIG.defaultCity;
          const initialStandard =
            queryStandard ?? preferred?.aqiStandard ?? APP_CONFIG.defaultStandard;
          setStandard(initialStandard);
          void loadAirQualityForCity(initialCity, initialStandard);
        }
      })
      .catch((err) => {
        if (!active) return;
        setProfileLoadError(
          getErrorMessage(err, "Unable to load household profiles."),
        );
        if (!urlHasFullAqTarget) {
          const initialCity = queryCity ?? APP_CONFIG.defaultCity;
          const initialStandard = queryStandard ?? APP_CONFIG.defaultStandard;
          setStandard(initialStandard);
          void loadAirQualityForCity(initialCity, initialStandard);
        }
      });

    return () => {
      active = false;
    };
  }, [applyResolvedProfiles, loadAirQualityForCity]);

  // Load saved routine + chat history when activeProfileId changes
  useEffect(() => {
    if (!activeProfileId) return;
    if (skipNextRoutineFetchForIdRef.current === activeProfileId) {
      skipNextRoutineFetchForIdRef.current = null;
      return;
    }
    let active = true;
    async function loadProfileState(id: string) {
      try {
        const state = await fetchRoutineState(id);
        if (!active) return;
        setPlan(state.plan);
        setChatMessages(state.history);
        setChatFollowUps([]);
        setChatTelemetry(null);
        setPlanError(null);
        setChatError(null);
      } catch (err) {
        if (!active) return;
        setPlan(null);
        setChatMessages([]);
        setChatFollowUps([]);
        setChatTelemetry(null);
        setPlanError(
          getErrorMessage(err, "Unable to load saved routine for this household."),
        );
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

  const handleSelectProfile = useCallback(
    (profileId: string) => {
      if (profileId === activeProfile?.id) return;
      resetActiveProfileDerivedState();
      persistActiveProfileId(profileId);
      const chosen = profiles.find((p) => p.id === profileId);
      if (chosen && chosen.city.toLowerCase() !== currentCity.toLowerCase()) {
        void loadAirQualityForCity(chosen.city, standard);
      }
    },
    [
      activeProfile?.id,
      currentCity,
      loadAirQualityForCity,
      persistActiveProfileId,
      profiles,
      resetActiveProfileDerivedState,
      standard,
    ],
  );

  const handleCreateProfile = async (
    input: HouseholdProfileInput,
  ): Promise<boolean> => {
    setIsSavingProfile(true);
    setProfileError(null);
    try {
      const created = await createProfile(input);
      setProfiles((prev) => [created, ...prev]);
      skipNextRoutineFetchForIdRef.current = created.id;
      resetActiveProfileDerivedState();
      persistActiveProfileId(created.id);
      if (created.city.toLowerCase() !== currentCity.toLowerCase()) {
        void loadAirQualityForCity(created.city, standard);
      }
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
      const remaining = profiles.filter((p) => p.id !== id);
      setProfiles(remaining);
      if (activeProfile?.id === id || activeProfileId === id) {
        resetActiveProfileDerivedState();
        const nextProfile = remaining[0] ?? null;
        persistActiveProfileId(nextProfile?.id ?? null);
        if (
          nextProfile &&
          nextProfile.city.toLowerCase() !== currentCity.toLowerCase()
        ) {
          void loadAirQualityForCity(nextProfile.city, standard);
        }
      }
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

  const handleCommandGeneratePlan = useCallback(() => {
    void handleGeneratePlan();
  }, [handleGeneratePlan]);

  const handleOpenChat = useCallback(() => {
    setChatDrawerOpen(true);
  }, []);

  const handleLogAction = async (input: ActionLogInput): Promise<boolean> => {
    setIsLoggingAction(true);
    setLogError(null);
    try {
      const res = await logCommunityAction(input);
      setCommunitySummary(res.summary);
      setCommunityLoadError(null);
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
    scrollToElementById("impact-simulator-section");
  };

  const handleSendChat = useCallback(
    async (message: string): Promise<boolean> => {
      if (!activeProfile) return false;
      setIsSendingChat(true);
      setChatError(null);
      try {
        const res = await sendChatMessage({
          profileId: activeProfile.id,
          message,
          standard,
          aqiStandard: standard,
          ...(report
            ? {
                city: report.city,
                lat: report.lat,
                lon: report.lon,
              }
            : {}),
        });
        setChatMessages((prev) => [...prev, res.userMessage, res.assistantMessage]);
        setChatFollowUps(res.suggestedFollowUps);
        setChatTelemetry(res.telemetry);
        return true;
      } catch (err) {
        setChatError(getErrorMessage(err, "Unable to reach VayuGuard assistant."));
        return false;
      } finally {
        setIsSendingChat(false);
      }
    },
    [activeProfile, report, standard],
  );

  const handleSignedIn = (user: UserSession) => {
    setSession({
      authenticated: true,
      user,
    });
  };

  const handleSignOut = async () => {
    try {
      await signOutSession();
      setSession({
        authenticated: false,
        user: null,
      });
    } catch {
      // Keep UI resilient
    }
  };

  const tone = resolveAtmosphereToneFromReport(report);

  return (
    <div
      data-atmos-tone={tone}
      data-contrast={highContrast ? "high" : "standard"}
      data-senior={seniorMode ? "true" : "false"}
      className="vg-root atmos-surface relative min-h-screen"
    >
      <AtmosphereBackdrop
        tone={tone}
        fixed
        highContrast={highContrast}
        showPhotography={Boolean(report) || !isLoadingCity}
      />

      <div className="relative z-10 flex min-h-screen flex-col">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>

        <TopUtilityBar
          currentCity={currentCity}
          standard={standard}
          isLoadingCity={isLoadingCity}
          cityError={cityError}
          session={session}
          onSearchCity={handleSearchCity}
          onUseCurrentLocation={handleUseCurrentLocation}
          onChangeStandard={handleChangeStandard}
          onDismissError={() => setCityError(null)}
          onOpenSignIn={() => setAuthModalOpen(true)}
          onSignOut={() => void handleSignOut()}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        />

        <main
          id="main-content"
          className="mx-auto w-full max-w-7xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8"
        >
          <AirQualityBanner
            report={report}
            isLoading={isLoadingCity}
            errorMessage={cityError}
            onRetry={() => void loadAirQualityForCity(currentCity, standard)}
            seniorMode={seniorMode}
            highContrast={highContrast}
          />

          <ProfileManager
            profiles={profiles}
            activeProfileId={activeProfileId}
            currentReport={report}
            standard={standard}
            isSaving={isSavingProfile}
            errorMessage={profileError}
            loadError={profileLoadError}
            onRetryLoad={() => void loadProfilesWithRetry()}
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
            onGeneratePlan={() => void handleGeneratePlan()}
            onLogAction={handleLogAction}
            onTestInSimulator={handleTestInSimulator}
          />

          <ImpactSimulatorPanel
            profile={activeProfile}
            ambientPm25={report ? report.pollutants.pm25 : null}
            isLoadingCity={isLoadingCity}
            communitySummary={communitySummary}
            communityLoadError={communityLoadError}
            isLogging={isLoggingAction}
            logError={logError}
            externalPresetRequest={externalPresetRequest}
            onLogAction={handleLogAction}
            onDeleteLog={handleDeleteLog}
            onRetryCommunityLogs={() => void loadCommunityLogs()}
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
          onGeneratePlan={handleCommandGeneratePlan}
          onOpenChat={handleOpenChat}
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
            setSession({
              authenticated: false,
              user: null,
            });
          }}
        />

        <SmogCopilotChat
          profile={activeProfile}
          report={report}
          messages={chatMessages}
          followUps={chatFollowUps}
          lastTelemetry={chatTelemetry}
          aiConfigured={aiConfigured}
          isSending={isSendingChat}
          errorMessage={chatError}
          userName={session?.user?.name ?? null}
          open={chatDrawerOpen}
          onOpenChange={setChatDrawerOpen}
          onSendMessage={handleSendChat}
        />

        <footer className="atmos-glass-bar mt-10 border-t py-5 pb-24 sm:pb-24">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="atmos-ink font-semibold">
                VayuGuard · Urban Air Quality &amp; Winter Smog Command
              </p>
              {report && (
                <span className="vg-senior-hide atmos-muted font-mono text-[11px]">
                  {report.city} · {tone.toUpperCase()} canvas
                </span>
              )}
            </div>
            <p className="vg-muted-text atmos-muted">
              WHO 2021 · US EPA 2024 · India CPCB NAQI · EPA Exposure Handbook
            </p>
          </div>
        </footer>
      </div>
    </div>
  );
}
