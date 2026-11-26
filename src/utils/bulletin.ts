import type {
  AirQualityReport,
  GeneratedSmogPlan,
  HouseholdProfile,
} from "@/types/contracts";
import { formatNumber, getStandardLabel } from "./format";
import { WHO_PM25_24H_GUIDELINE } from "./presentation";

/**
 * Formats a copy-ready neighborhood / RWA / school smog advisory bulletin
 * grounded in live telemetry and 100-home scaling metrics.
 */
export function buildCommunityBulletin(
  report: AirQualityReport,
  profile: HouseholdProfile,
  plan: GeneratedSmogPlan
): string {
  const standardText = getStandardLabel(report.standard);
  const topSteps = plan.routineSteps
    .slice(0, 3)
    .map((step, idx) => `${idx + 1}. [${step.timeWindow}] ${step.title}: ${step.action}`)
    .join("\n");

  return [
    `VAYUGUARD NEIGHBORHOOD / RWA & SCHOOL SMOG ADVISORY — ${report.city.toUpperCase()}, ${report.country.toUpperCase()}`,
    `Status: AQI ${report.aqi} (${report.category}, ${standardText}) | PM2.5: ${formatNumber(report.pollutants.pm25, 1)} µg/m³ (${formatNumber(report.pollutants.pm25 / WHO_PM25_24H_GUIDELINE, 1)}x WHO 24h limit)`,
    `Winter Inversion Risk: ${report.inversionRisk.toUpperCase()} — ${report.inversionReason}`,
    `Best Clean-Air Ventilation Window: ${report.bestVentilationWindow}`,
    "",
    "RECOMMENDED COMMUNITY PROTOCOL TODAY:",
    topSteps,
    "",
    `PROTECTING VULNERABLE NEIGHBORS (${profile.members.length}-member household benchmark):`,
    `- Keep indoor spaces combustion-free (zero incense, candles, or open trash/leaf burning).`,
    `- Use kitchen exhaust hoods during cooking and seal peak-inversion window gaps.`,
    `- Wear snug N95/KN95 masks outdoors when PM2.5 exceeds 35 µg/m³.`,
    "",
    "100-HOME NEIGHBORHOOD SCALING IMPACT:",
    `- Collective CO2e avoided: ${formatNumber(plan.directImpact.community100HomesCo2eKg, 1)} kg CO2e/week`,
    `- Collective PM2.5 emissions avoided: ${formatNumber(plan.directImpact.community100HomesPm25SavedG, 1)} g PM2.5/week`,
  ].join("\n");
}
