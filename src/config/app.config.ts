import type { AqiStandard, MaskType } from "@/types/contracts";

/**
 * Client-safe application defaults, UI constants, and browser storage keys.
 * Kept strictly separated from business logic components and server secrets.
 */
export const APP_CONFIG = {
  name: "VayuGuard",
  subtitle: "Urban Air Quality & Winter Smog Assistant",
  defaultCity: "New Delhi",
  defaultCountry: "India",
  defaultLat: 28.6139,
  defaultLon: 77.209,
  defaultStandard: "US_EPA" as AqiStandard,
  defaultAmbientPm25: 65,
  quickCities: ["New Delhi", "Bengaluru", "London", "Salt Lake City"] as readonly string[],
  starterChatQuestions: [
    "When is it safest to open windows today?",
    "How can I build a low-cost Corsi-Rosenthal filter?",
    "What mask and commute timing protect our vulnerable members?",
  ] as readonly string[],
  storageKeys: {
    activeProfileId: "vayuguard_active_profile_id",
    highContrast: "vayuguard_high_contrast",
    seniorMode: "vayuguard_senior_mode",
  },
  featuredMapStations: [
    { city: "New Delhi", country: "India", lat: 28.6139, lon: 77.209 },
    { city: "Bengaluru", country: "India", lat: 12.9716, lon: 77.5946 },
    { city: "London", country: "United Kingdom", lat: 51.5074, lon: -0.1278 },
    { city: "Salt Lake City", country: "United States", lat: 40.7608, lon: -111.891 },
    { city: "Beijing", country: "China", lat: 39.9042, lon: 116.4074 },
    { city: "Los Angeles", country: "United States", lat: 34.0522, lon: -118.2437 },
  ] as const,
  timings: {
    simulatorDebounceMs: 80,
    geolocationTimeoutMs: 6_000,
    copyFeedbackDurationMs: 2_500,
    actionLogToastDurationMs: 3_500,
    apiRequestTimeoutMs: 25_000,
  },
  defaultSimulatorControls: {
    maskType: "n95_kn95" as MaskType,
    enableHepaPurifier: false,
    enableCorsiRosenthal: true,
    sealWindowsDuringPeak: true,
    useExhaustHoodWhenCooking: true,
    eliminateIncenseAndCandles: true,
    shiftCommuteToTransitOrEv: false,
    switchToInductionCooking: false,
    commuteDaysPerWeek: 5,
  },
} as const;
