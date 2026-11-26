import { APP_CONFIG } from "@/config/app.config";
import type {
  AirQualityReport,
  AqiStandard,
  HouseholdProfile,
  HouseholdProfileInput,
} from "@/types/contracts";

/**
 * Formats a numeric value to fixed decimals, returning `"0"` if non-finite.
 */
export function formatNumber(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return "0";
  return value.toFixed(decimals);
}

/**
 * Formats an integer count with singular/plural noun agreement (e.g., `"1 member"` vs `"3 members"`).
 */
export function formatCountLabel(
  count: number,
  singular: string,
  plural = `${singular}s`
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * Returns the human-readable label for a supported AQI standard.
 */
export function getStandardLabel(standard: AqiStandard): string {
  return standard === "US_EPA" ? "US EPA 2024" : "India CPCB NAQI";
}

/**
 * Returns the formal scientific standard label used in advisories and digests.
 */
export function getStandardFormalLabel(standard: AqiStandard): string {
  return standard === "INDIA_CPCB" ? "India CPCB NAQI" : "US EPA AQI";
}

/**
 * Converts a persisted `HouseholdProfile` record into a clean `HouseholdProfileInput`
 * suitable for simulations or profile editing forms.
 */
export function profileToProfileInput(profile: HouseholdProfile): HouseholdProfileInput {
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
    members: profile.members.map((member) => ({
      id: member.id,
      name: member.name,
      ageYears: member.ageYears,
      sensitivity: member.sensitivity,
      outdoorHoursDaily: member.outdoorHoursDaily ?? 2,
      notes: member.notes,
    })),
  };
}

/**
 * Builds an initialized blank household profile draft seeded from the active city report.
 */
export function buildBlankProfileDraft(
  report: AirQualityReport | null,
  standard: AqiStandard
): HouseholdProfileInput {
  return {
    city: report?.city ?? APP_CONFIG.defaultCity,
    country: report?.country ?? APP_CONFIG.defaultCountry,
    lat: report?.lat ?? APP_CONFIG.defaultLat,
    lon: report?.lon ?? APP_CONFIG.defaultLon,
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
