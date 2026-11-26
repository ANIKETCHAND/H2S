import {
  CIGARETTE_EQUIVALENT_CAVEAT,
  WHO_2021_AQG,
} from "@/domain/constants";
import type {
  ActionCategory,
  AiMode,
  AirQualityDataSource,
  AqiStandard,
  CommuteMode,
  HomeType,
  HourlyForecastPoint,
  InversionRisk,
  MaskType,
  MemberSensitivity,
  PollutantKey,
  StoveType,
  VentilationType,
  WeatherDataSource,
} from "@/types/contracts";
import { getStandardLabel } from "./format";

export { CIGARETTE_EQUIVALENT_CAVEAT };
export const WHO_PM25_24H_GUIDELINE = WHO_2021_AQG.pm25.guideline24hUgM3;

export interface AqiVisualMeta {
  label: string;
  standardLabel: string;
  badgeClasses: string;
  borderClasses: string;
  accentHex: string;
  severityLevel: "good" | "moderate" | "usg" | "unhealthy" | "very_unhealthy" | "hazardous";
}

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
  pm25: { name: "PM2.5", unit: "µg/m³", who24h: `WHO 24h: ${WHO_2021_AQG.pm25.guideline24hUgM3}` },
  pm10: { name: "PM10", unit: "µg/m³", who24h: `WHO 24h: ${WHO_2021_AQG.pm10.guideline24hUgM3}` },
  no2: { name: "NO₂", unit: "µg/m³", who24h: `WHO 24h: ${WHO_2021_AQG.no2.guideline24hUgM3}` },
  o3: { name: "O₃", unit: "µg/m³", who24h: `WHO 8h: ${WHO_2021_AQG.o3.guideline8hPeakUgM3}` },
  so2: { name: "SO₂", unit: "µg/m³", who24h: `WHO 24h: ${WHO_2021_AQG.so2.guideline24hUgM3}` },
  co: { name: "CO", unit: "mg/m³", who24h: `WHO 24h: ${WHO_2021_AQG.co.guideline24hMgM3}` },
};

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
  category: string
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

/**
 * Returns badge text and style classes for the live weather telemetry source.
 */
export function getWeatherSourceBadge(source: WeatherDataSource): {
  label: string;
  classes: string;
} {
  switch (source) {
    case "google-weather":
      return {
        label: "Google Weather",
        classes: "bg-blue-50 text-blue-900 border-blue-700",
      };
    case "open-meteo":
      return {
        label: "Open-Meteo Weather",
        classes: "bg-teal-50 text-teal-900 border-teal-700",
      };
    case "deterministic-fallback":
      return {
        label: "Seasonal Weather Fallback",
        classes: "bg-amber-50 text-amber-900 border-amber-700",
      };
  }
}

export interface ActivitySafetyMatrix {
  windowsAction: string;
  windowsSafe: boolean;
  walkJogAdvice: string;
  walkJogLevel: "ok" | "caution" | "indoors";
  maskGrade: string;
  dispersionSummary: string;
}

/**
 * Derives actionable hourly guidance for window ventilation, outdoor exercise,
 * respirator grade, and boundary-layer atmospheric dispersion.
 */
export function computeActivitySafetyMatrix(
  point: HourlyForecastPoint,
  standard: AqiStandard,
): ActivitySafetyMatrix {
  const highThreshold = standard === "INDIA_CPCB" ? 200 : 150;
  const moderateThreshold = 100;
  const isSevere =
    point.inversionRisk === "severe" ||
    point.aqi > highThreshold ||
    point.pm25 > 65;
  const isModerate =
    !isSevere &&
    (point.inversionRisk === "high" ||
      point.aqi > moderateThreshold ||
      point.pm25 > 35.4);

  const windowsAction = point.ventilationWindowOpen
    ? "Open 20–30m Cross-Draft"
    : "Seal Windows & Filter";

  const walkJogAdvice = isSevere
    ? "Move Exercise Indoors"
    : isModerate
      ? "Shorten & Avoid Roads"
      : "Outdoor Walk / Jog OK";

  const walkJogLevel: ActivitySafetyMatrix["walkJogLevel"] = isSevere
    ? "indoors"
    : isModerate
      ? "caution"
      : "ok";

  const maskGrade = isSevere
    ? "Tight N95 / KN95 Required"
    : isModerate
      ? "N95 / KN95 Recommended"
      : "Optional (Sensitive: KN95)";

  const windText =
    typeof point.windSpeedKmh === "number"
      ? `${point.windSpeedKmh.toFixed(1)} km/h`
      : "Calm";
  const blhText =
    typeof point.boundaryLayerHeightM === "number"
      ? `${Math.round(point.boundaryLayerHeightM)} m BLH`
      : "Mixing est.";

  return {
    windowsAction,
    windowsSafe: point.ventilationWindowOpen,
    walkJogAdvice,
    walkJogLevel,
    maskGrade,
    dispersionSummary: `${blhText} · ${windText}`,
  };
}
