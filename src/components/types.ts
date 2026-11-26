import type {
  ActionCategory,
  AiMode,
  AirQualityDataSource,
  AirQualityReport,
  AqiStandard,
  CommuteMode,
  GeneratedSmogPlan,
  HomeType,
  HouseholdProfile,
  InversionRisk,
  MaskType,
  MemberSensitivity,
  PollutantKey,
  StoveType,
  VentilationType,
} from "@/types/contracts";

export interface HealthStatus {
  ok: boolean;
  database: boolean;
  aiConfigured: boolean;
  mapsConfigured: boolean;
  timestampIso: string;
}

export interface AqiVisualMeta {
  label: string;
  standardLabel: string;
  badgeClasses: string;
  borderClasses: string;
  accentHex: string;
  severityLevel: "good" | "moderate" | "usg" | "unhealthy" | "very_unhealthy" | "hazardous";
}

export const QUICK_CITIES: readonly string[] = [
  "New Delhi",
  "Bengaluru",
  "London",
  "Salt Lake City",
];

export const WHO_PM25_24H_GUIDELINE = 15;
export const CIGARETTE_EQUIVALENT_CAVEAT =
  "Berkeley Earth epidemiological mortality-risk heuristic (~22 µg/m³ PM2.5/day ≈ 1 cigarette/day), not literal tobacco-smoke chemical equivalence.";

export const SENSITIVITY_LABELS: Record<MemberSensitivity, string> = {
  infant_child: "Infant / Child",
  elderly: "Elderly (65+)",
  asthma_copd: "Asthma / COPD",
  pregnant: "Pregnant",
  outdoor_worker: "Outdoor Worker",
  general: "General Adult",
};

export const HOME_TYPE_LABELS: Record<HomeType, string> = {
  apartment: "Apartment",
  independent_house: "Independent House",
  townhouse: "Townhouse",
  studio: "Studio",
  dorm: "Dorm / Hostel",
};

export const VENTILATION_TYPE_LABELS: Record<VentilationType, string> = {
  natural_windows: "Natural Windows",
  split_ac_recirculating: "Split AC (Recirculating)",
  central_hvac_filtered: "Central HVAC (Filtered)",
  cross_ventilation: "Cross Ventilation",
  mixed: "Mixed Ventilation",
};

export const STOVE_TYPE_LABELS: Record<StoveType, string> = {
  lpg_gas: "LPG Cylinder Gas",
  piped_natural_gas: "Piped Natural Gas",
  induction_electric: "Induction / Electric",
  biomass_solid_fuel: "Biomass / Solid Fuel",
  mixed: "Mixed Fuels",
};

export const COMMUTE_MODE_LABELS: Record<CommuteMode, string> = {
  car_petrol_diesel: "Petrol / Diesel Car",
  car_ev: "Electric Car (EV)",
  two_wheeler: "Two-Wheeler / Scooter",
  public_transit: "Public Transit (Metro/Bus)",
  walk_cycle: "Walk / Cycle",
  work_from_home: "Work From Home",
};

export const ACTION_CATEGORY_LABELS: Record<ActionCategory, string> = {
  filtration: "Filtration",
  ventilation: "Ventilation",
  masking: "Masking",
  cooking: "Clean Cooking",
  commute: "Clean Commute",
  combustion_free: "Combustion-Free",
};

export const MASK_TYPE_LABELS: Record<MaskType, { label: string; protection: string }> = {
  none: { label: "None", protection: "0% filter" },
  surgical: { label: "Surgical", protection: "~40% filter" },
  n95_kn95: { label: "N95 / KN95", protection: "95% filter" },
};

export const POLLUTANT_META: Record<
  PollutantKey,
  { name: string; unit: string; who24h: string }
> = {
  pm25: { name: "PM2.5", unit: "µg/m³", who24h: "WHO 24h: 15" },
  pm10: { name: "PM10", unit: "µg/m³", who24h: "WHO 24h: 45" },
  no2: { name: "NO₂", unit: "µg/m³", who24h: "WHO 24h: 25" },
  o3: { name: "O₃", unit: "µg/m³", who24h: "WHO 8h: 100" },
  so2: { name: "SO₂", unit: "µg/m³", who24h: "WHO 24h: 40" },
  co: { name: "CO", unit: "mg/m³", who24h: "WHO 24h: 4" },
};

export function getStandardLabel(standard: AqiStandard): string {
  return standard === "US_EPA" ? "US EPA 2024" : "India CPCB NAQI";
}

export function getSourceLabel(source: AirQualityDataSource): {
  label: string;
  classes: string;
} {
  switch (source) {
    case "google-air-quality":
      return {
        label: "Google Air Quality",
        classes: "bg-blue-50 text-blue-900 border-blue-700",
      };
    case "open-meteo":
      return {
        label: "Open-Meteo Live",
        classes: "bg-teal-50 text-teal-900 border-teal-700",
      };
    case "deterministic-fallback":
      return {
        label: "Seasonal Fallback",
        classes: "bg-amber-50 text-amber-900 border-amber-700",
      };
  }
}

export function getAiModeBadge(mode: AiMode | undefined): {
  label: string;
  classes: string;
} {
  if (mode === "gemini-live") {
    return {
      label: "Gemini Live",
      classes: "bg-emerald-50 text-emerald-900 border-emerald-700",
    };
  }
  return {
    label: "Deterministic Fallback",
    classes: "bg-slate-100 text-slate-900 border-slate-600",
  };
}

export function getAqiVisualMeta(
  aqi: number,
  standard: AqiStandard,
  category: string,
): AqiVisualMeta {
  const standardLabel = getStandardLabel(standard);

  if (standard === "INDIA_CPCB") {
    if (aqi <= 50) {
      return {
        label: category,
        standardLabel,
        badgeClasses: "bg-emerald-50 text-emerald-900 border-emerald-700",
        borderClasses: "border-l-emerald-700",
        accentHex: "#047857",
        severityLevel: "good",
      };
    }
    if (aqi <= 100) {
      return {
        label: category,
        standardLabel,
        badgeClasses: "bg-lime-50 text-lime-900 border-lime-700",
        borderClasses: "border-l-lime-700",
        accentHex: "#4D7C0F",
        severityLevel: "moderate",
      };
    }
    if (aqi <= 200) {
      return {
        label: category,
        standardLabel,
        badgeClasses: "bg-amber-50 text-amber-900 border-amber-700",
        borderClasses: "border-l-amber-700",
        accentHex: "#B45309",
        severityLevel: "usg",
      };
    }
    if (aqi <= 300) {
      return {
        label: category,
        standardLabel,
        badgeClasses: "bg-orange-50 text-orange-900 border-orange-700",
        borderClasses: "border-l-orange-700",
        accentHex: "#C2410C",
        severityLevel: "unhealthy",
      };
    }
    if (aqi <= 400) {
      return {
        label: category,
        standardLabel,
        badgeClasses: "bg-red-50 text-red-900 border-red-700",
        borderClasses: "border-l-red-700",
        accentHex: "#B91C1C",
        severityLevel: "very_unhealthy",
      };
    }
    return {
      label: category,
      standardLabel,
      badgeClasses: "bg-rose-50 text-rose-950 border-rose-800",
      borderClasses: "border-l-rose-800",
      accentHex: "#881337",
      severityLevel: "hazardous",
    };
  }

  // US EPA 2024 breakpoints
  if (aqi <= 50) {
    return {
      label: category,
      standardLabel,
      badgeClasses: "bg-emerald-50 text-emerald-900 border-emerald-700",
      borderClasses: "border-l-emerald-700",
      accentHex: "#047857",
      severityLevel: "good",
    };
  }
  if (aqi <= 100) {
    return {
      label: category,
      standardLabel,
      badgeClasses: "bg-amber-50 text-amber-900 border-amber-700",
      borderClasses: "border-l-amber-700",
      accentHex: "#B45309",
      severityLevel: "moderate",
    };
  }
  if (aqi <= 150) {
    return {
      label: category,
      standardLabel,
      badgeClasses: "bg-orange-50 text-orange-900 border-orange-700",
      borderClasses: "border-l-orange-700",
      accentHex: "#C2410C",
      severityLevel: "usg",
    };
  }
  if (aqi <= 200) {
    return {
      label: category,
      standardLabel,
      badgeClasses: "bg-red-50 text-red-900 border-red-700",
      borderClasses: "border-l-red-700",
      accentHex: "#B91C1C",
      severityLevel: "unhealthy",
    };
  }
  if (aqi <= 300) {
    return {
      label: category,
      standardLabel,
      badgeClasses: "bg-purple-50 text-purple-950 border-purple-800",
      borderClasses: "border-l-purple-800",
      accentHex: "#6B21A8",
      severityLevel: "very_unhealthy",
    };
  }
  return {
    label: category,
    standardLabel,
    badgeClasses: "bg-rose-50 text-rose-950 border-rose-800",
    borderClasses: "border-l-rose-800",
    accentHex: "#881337",
    severityLevel: "hazardous",
  };
}

export function getInversionMeta(risk: InversionRisk): {
  label: string;
  classes: string;
} {
  switch (risk) {
    case "low":
      return {
        label: "Low Inversion Risk",
        classes: "bg-emerald-50 text-emerald-900 border-emerald-700",
      };
    case "moderate":
      return {
        label: "Moderate Inversion Risk",
        classes: "bg-amber-50 text-amber-900 border-amber-700",
      };
    case "high":
      return {
        label: "High Inversion Trap",
        classes: "bg-orange-50 text-orange-900 border-orange-700",
      };
    case "severe":
      return {
        label: "Severe Winter Inversion",
        classes: "bg-rose-50 text-rose-950 border-rose-800",
      };
  }
}

export function formatNumber(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return "0";
  return value.toFixed(decimals);
}

export function formatObservedTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function buildCommunityBulletin(
  report: AirQualityReport,
  profile: HouseholdProfile,
  plan: GeneratedSmogPlan,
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
