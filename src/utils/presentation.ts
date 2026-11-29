import { computeIndiaCpcbAqi, computeUsEpaAqi } from "@/domain/aqi";
import {
  CIGARETTE_EQUIVALENT_CAVEAT,
  WHO_2021_AQG,
} from "@/domain/constants";
import type {
  ActionCategory,
  AiMode,
  AirQualityDataSource,
  AirQualityReport,
  AqiStandard,
  CommuteMode,
  DailyForecastPoint,
  HealthOutlookCard,
  HealthOutlookTier,
  HomeType,
  HourlyForecastPoint,
  InversionRisk,
  MaskType,
  MemberSensitivity,
  PollutantKey,
  PollutantMetrics,
  PressureTendency,
  StoveType,
  VentilationType,
  WeatherDataSource,
} from "@/types/contracts";
import { clamp } from "./math";
import { formatNumber, getStandardLabel } from "./format";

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

export interface AqiScaleBand {
  rangeLabel: string;
  minAqi: number;
  maxAqi: number;
  category: string;
  accentHex: string;
  badgeClasses: string;
  healthGuidance: string;
  severityLevel: AqiVisualMeta["severityLevel"];
}

export interface PollutantCardReading {
  key: PollutantKey | "dust" | "aerosolOpticalDepth";
  name: string;
  fullName: string;
  valueDisplay: string;
  unit: string;
  secondaryValueDisplay?: string;
  subIndex?: number;
  tierLabel: string;
  accentHex: string;
  badgeClasses: string;
  barPct: number;
  whoComparison: string;
  guide: string;
  isDominant: boolean;
}

export interface HealthCardVisualMeta {
  accentHex: string;
  badgeClasses: string;
  barColorHex: string;
  modeLabel: string;
  fillPct: number;
}

export interface DailyHealthOutlookPoint {
  dateIso: string;
  dayLabel: string;
  score: number;
  tier: HealthOutlookTier;
  aqAvailable: boolean;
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

const POLLUTANT_GUIDE_TEXT: Record<
  PollutantKey,
  { fullName: string; guide: string }
> = {
  pm25: {
    fullName: "Fine Particulate Matter (≤2.5 µm)",
    guide:
      "Microscopic combustion & secondary aerosols that penetrate deep into alveoli and enter systemic circulation.",
  },
  pm10: {
    fullName: "Coarse Inhalable Particulates (≤10 µm)",
    guide:
      "Road dust, construction debris, and resuspended particles irritating upper airways and eyes.",
  },
  no2: {
    fullName: "Nitrogen Dioxide",
    guide:
      "Traffic tailpipe and fossil-heating gas that inflames bronchial linings and worsens asthma triggers.",
  },
  so2: {
    fullName: "Sulfur Dioxide",
    guide:
      "Industrial and coal-burning gas that causes rapid airway constriction and forms secondary sulfate haze.",
  },
  co: {
    fullName: "Carbon Monoxide",
    guide:
      "Incomplete-combustion gas from idling vehicles and biomass stoves; lowers oxygen delivery indoors if unvented.",
  },
  o3: {
    fullName: "Ground-Level Ozone",
    guide:
      "Sunlight-driven photochemical oxidant that peaks in afternoons and irritates lung tissue during outdoor exercise.",
  },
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

/**
 * Returns the 6 official AQI severity scale bands for US EPA May 2024 or India CPCB NAQI.
 */
export function getAqiScaleBands(standard: AqiStandard): AqiScaleBand[] {
  if (standard === "INDIA_CPCB") {
    return [
      {
        rangeLabel: "0 – 50",
        minAqi: 0,
        maxAqi: 50,
        category: "Good",
        accentHex: "#047857",
        badgeClasses: "bg-emerald-50 text-emerald-900 border-emerald-700",
        healthGuidance: "Minimal respiratory impact; safe for normal outdoor activity and window airing.",
        severityLevel: "good",
      },
      {
        rangeLabel: "51 – 100",
        minAqi: 51,
        maxAqi: 100,
        category: "Satisfactory",
        accentHex: "#4D7C0F",
        badgeClasses: "bg-lime-50 text-lime-900 border-lime-700",
        healthGuidance: "Minor breathing discomfort to highly sensitive individuals.",
        severityLevel: "moderate",
      },
      {
        rangeLabel: "101 – 200",
        minAqi: 101,
        maxAqi: 200,
        category: "Moderately Polluted",
        accentHex: "#B45309",
        badgeClasses: "bg-amber-50 text-amber-900 border-amber-700",
        healthGuidance: "Breathing discomfort for people with asthma, lung, or heart conditions; limit heavy exertion.",
        severityLevel: "usg",
      },
      {
        rangeLabel: "201 – 300",
        minAqi: 201,
        maxAqi: 300,
        category: "Poor",
        accentHex: "#C2410C",
        badgeClasses: "bg-orange-50 text-orange-900 border-orange-700",
        healthGuidance: "Discomfort on prolonged exposure; wear N95/KN95 masks outdoors and run indoor HEPA.",
        severityLevel: "unhealthy",
      },
      {
        rangeLabel: "301 – 400",
        minAqi: 301,
        maxAqi: 400,
        category: "Very Poor",
        accentHex: "#B91C1C",
        badgeClasses: "bg-red-50 text-red-900 border-red-700",
        healthGuidance: "Respiratory illness risk on prolonged exposure; seal windows and shift workouts indoors.",
        severityLevel: "very_unhealthy",
      },
      {
        rangeLabel: "401 – 500",
        minAqi: 401,
        maxAqi: 999,
        category: "Severe",
        accentHex: "#881337",
        badgeClasses: "bg-rose-50 text-rose-950 border-rose-800",
        healthGuidance: "Affects healthy people too; avoid outdoor exertion and run continuous indoor air cleaning.",
        severityLevel: "hazardous",
      },
    ];
  }

  return [
    {
      rangeLabel: "0 – 50",
      minAqi: 0,
      maxAqi: 50,
      category: "Good",
      accentHex: "#047857",
      badgeClasses: "bg-emerald-50 text-emerald-900 border-emerald-700",
      healthGuidance: "Clean atmospheric dispersion; ideal for outdoor exercise and natural ventilation.",
      severityLevel: "good",
    },
    {
      rangeLabel: "51 – 100",
      minAqi: 51,
      maxAqi: 100,
      category: "Moderate",
      accentHex: "#B45309",
      badgeClasses: "bg-amber-50 text-amber-900 border-amber-700",
      healthGuidance: "Acceptable overall; unusually sensitive individuals should monitor symptoms.",
      severityLevel: "moderate",
    },
    {
      rangeLabel: "101 – 150",
      minAqi: 101,
      maxAqi: 150,
      category: "Unhealthy for Sensitive Groups",
      accentHex: "#C2410C",
      badgeClasses: "bg-orange-50 text-orange-900 border-orange-700",
      healthGuidance: "Children, elderly adults, and asthma/COPD groups should reduce intense outdoor exertion.",
      severityLevel: "usg",
    },
    {
      rangeLabel: "151 – 200",
      minAqi: 151,
      maxAqi: 200,
      category: "Unhealthy",
      accentHex: "#B91C1C",
      badgeClasses: "bg-red-50 text-red-900 border-red-700",
      healthGuidance: "Everyone may experience airway irritation; wear N95/KN95 masks and close windows.",
      severityLevel: "unhealthy",
    },
    {
      rangeLabel: "201 – 300",
      minAqi: 201,
      maxAqi: 300,
      category: "Very Unhealthy",
      accentHex: "#6B21A8",
      badgeClasses: "bg-purple-50 text-purple-950 border-purple-800",
      healthGuidance: "Health alert: keep vulnerable groups indoors with HEPA/Corsi-Rosenthal filtration.",
      severityLevel: "very_unhealthy",
    },
    {
      rangeLabel: "301 – 500",
      minAqi: 301,
      maxAqi: 999,
      category: "Hazardous",
      accentHex: "#881337",
      badgeClasses: "bg-rose-50 text-rose-950 border-rose-800",
      healthGuidance: "Emergency air conditions: eliminate indoor combustion and avoid all unmasked outdoor exposure.",
      severityLevel: "hazardous",
    },
  ];
}

function getBandCategoryForSubIndex(subIndex: number, standard: AqiStandard): string {
  const bands = getAqiScaleBands(standard);
  const found = bands.find((b) => subIndex >= b.minAqi && subIndex <= b.maxAqi);
  return found?.category ?? bands[bands.length - 1]?.category ?? "Moderate";
}

/**
 * Builds AccuWeather-style pollutant subcard readings with tier colors, WHO comparisons,
 * and educational guides for all 6 criteria pollutants plus Dust & AOD when present.
 */
export function buildPollutantReadings(
  pollutants: PollutantMetrics,
  standard: AqiStandard,
  dominantPollutant: PollutantKey
): PollutantCardReading[] {
  const aqiResult =
    standard === "INDIA_CPCB"
      ? computeIndiaCpcbAqi(pollutants)
      : computeUsEpaAqi(pollutants);

  const orderedKeys: PollutantKey[] = ["pm25", "pm10", "no2", "so2", "co", "o3"];
  const cards: PollutantCardReading[] = orderedKeys.map((key) => {
    const rawVal = pollutants[key];
    const subIndex = aqiResult.subIndices[key];
    const bandCategory = getBandCategoryForSubIndex(subIndex, standard);
    const visual = getAqiVisualMeta(subIndex, standard, bandCategory);
    const meta = POLLUTANT_META[key];
    const guideInfo = POLLUTANT_GUIDE_TEXT[key];

    const whoThresholdUg =
      key === "pm25"
        ? WHO_2021_AQG.pm25.guideline24hUgM3
        : key === "pm10"
          ? WHO_2021_AQG.pm10.guideline24hUgM3
          : key === "no2"
            ? WHO_2021_AQG.no2.guideline24hUgM3
            : key === "so2"
              ? WHO_2021_AQG.so2.guideline24hUgM3
              : key === "o3"
                ? WHO_2021_AQG.o3.guideline8hPeakUgM3
                : WHO_2021_AQG.co.guideline24hUgM3;

    const ratio = rawVal / whoThresholdUg;
    const whoComparison =
      ratio > 1
        ? `${formatNumber(ratio, 1)}x ${meta.who24h}`
        : `Within ${meta.who24h}`;

    return {
      key,
      name: meta.name,
      fullName: guideInfo.fullName,
      valueDisplay: key === "co" ? formatNumber(rawVal, 0) : formatNumber(rawVal, 1),
      unit: "µg/m³",
      secondaryValueDisplay:
        key === "co" ? `${formatNumber(rawVal / 1000, 2)} mg/m³` : undefined,
      subIndex,
      tierLabel: visual.label,
      accentHex: visual.accentHex,
      badgeClasses: visual.badgeClasses,
      barPct: clamp(Math.round((subIndex / 300) * 100), 8, 100),
      whoComparison,
      guide: guideInfo.guide,
      isDominant: dominantPollutant === key,
    };
  });

  if (typeof pollutants.dust === "number" && Number.isFinite(pollutants.dust)) {
    const dustVal = pollutants.dust;
    const tier =
      dustVal <= 20
        ? {
            label: "Low",
            hex: "#047857",
            classes: "bg-emerald-50 text-emerald-900 border-emerald-700",
          }
        : dustVal <= 50
          ? {
              label: "Moderate",
              hex: "#B45309",
              classes: "bg-amber-50 text-amber-900 border-amber-700",
            }
          : dustVal <= 100
            ? {
                label: "Elevated",
                hex: "#C2410C",
                classes: "bg-orange-50 text-orange-900 border-orange-700",
              }
            : {
                label: "High",
                hex: "#B91C1C",
                classes: "bg-red-50 text-red-900 border-red-700",
              };

    cards.push({
      key: "dust",
      name: "Dust",
      fullName: "CAMS Mineral & Resuspended Dust",
      valueDisplay: formatNumber(dustVal, 1),
      unit: "µg/m³",
      tierLabel: tier.label,
      accentHex: tier.hex,
      badgeClasses: tier.classes,
      barPct: clamp(Math.round((dustVal / 120) * 100), 8, 100),
      whoComparison: "Coarse mineral plume load",
      guide:
        "Wind-blown mineral dust and dry-road particles that raise coarse PM10 and irritate eyes and sinuses.",
      isDominant: false,
    });
  }

  if (
    typeof pollutants.aerosolOpticalDepth === "number" &&
    Number.isFinite(pollutants.aerosolOpticalDepth)
  ) {
    const aod = pollutants.aerosolOpticalDepth;
    const tier =
      aod < 0.2
        ? {
            label: "Clear Sky",
            hex: "#047857",
            classes: "bg-emerald-50 text-emerald-900 border-emerald-700",
          }
        : aod < 0.5
          ? {
              label: "Moderate Haze",
              hex: "#B45309",
              classes: "bg-amber-50 text-amber-900 border-amber-700",
            }
          : aod < 0.9
            ? {
                label: "Heavy Haze",
                hex: "#C2410C",
                classes: "bg-orange-50 text-orange-900 border-orange-700",
              }
            : {
                label: "Dense Plume",
                hex: "#B91C1C",
                classes: "bg-red-50 text-red-900 border-red-700",
              };

    cards.push({
      key: "aerosolOpticalDepth",
      name: "AOD",
      fullName: "Column Aerosol Optical Depth (550 nm)",
      valueDisplay: formatNumber(aod, 2),
      unit: "index",
      tierLabel: tier.label,
      accentHex: tier.hex,
      badgeClasses: tier.classes,
      barPct: clamp(Math.round((aod / 1.5) * 100), 8, 100),
      whoComparison: "Satellite column haze metric",
      guide:
        "Measures total column sunlight attenuation by suspended smoke, haze, and fine aerosols aloft.",
      isDominant: false,
    });
  }

  return cards;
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

/**
 * Formats 3-hour barometric tendency with directional indicator.
 */
export function formatPressureTendency(tendency?: PressureTendency): {
  arrow: string;
  label: string;
  display: string;
} {
  switch (tendency) {
    case "rising":
      return { arrow: "↑", label: "Rising", display: "↑ Rising" };
    case "falling":
      return { arrow: "↓", label: "Falling", display: "↓ Falling" };
    case "steady":
    default:
      return { arrow: "↔", label: "Steady", display: "↔ Steady" };
  }
}

/**
 * Formats cloud ceiling height in meters or returns `"Unlimited"` when null.
 */
export function formatCloudCeiling(ceilingM?: number | null): string {
  if (ceilingM === null) return "Unlimited";
  if (typeof ceilingM !== "number" || !Number.isFinite(ceilingM)) return "—";
  return `${Math.round(ceilingM).toLocaleString("en-US")} m`;
}

/**
 * Formats an ISO timestamp string into local wall-clock `HH:MM`, preserving city-local timestamps.
 */
export function formatClockTime(iso?: string): string {
  if (!iso || typeof iso !== "string") return "—";
  const match = /T(\d{2}:\d{2})/.exec(iso);
  if (match?.[1]) {
    return match[1];
  }
  if (/^\d{2}:\d{2}/.test(iso)) {
    return iso.slice(0, 5);
  }
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
}

/**
 * Formats a duration in seconds as `Xh YYm` (e.g. `10h 38m`).
 */
export function formatDurationHoursMinutes(seconds?: number): string {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) {
    return "—";
  }
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}h ${String(mins).padStart(2, "0")}m`;
}

/**
 * Returns WCAG AA accessible visual metadata for a Health & Activity Outlook card,
 * properly separating risk indices (lower = safer) from suitability indices (higher = better).
 */
export function getHealthCardVisualMeta(card: HealthOutlookCard): HealthCardVisualMeta {
  const isRiskIndex = card.category === "respiratory" || card.category === "allergen";
  const fillPct = clamp(Math.round(card.score), 6, 100);

  if (isRiskIndex) {
    if (card.available === false) {
      return {
        accentHex: "#475569",
        badgeClasses: "bg-slate-100 text-slate-900 border-slate-600",
        barColorHex: "#475569",
        modeLabel: "Feed Unavailable",
        fillPct: 0,
      };
    }
    if (card.score >= 90) {
      return {
        accentHex: "#881337",
        badgeClasses: "bg-rose-50 text-rose-950 border-rose-800",
        barColorHex: "#881337",
        modeLabel: "Trigger Risk",
        fillPct,
      };
    }
    if (card.score >= 75) {
      return {
        accentHex: "#B91C1C",
        badgeClasses: "bg-red-50 text-red-900 border-red-700",
        barColorHex: "#B91C1C",
        modeLabel: "Trigger Risk",
        fillPct,
      };
    }
    if (card.score >= 50) {
      return {
        accentHex: "#C2410C",
        badgeClasses: "bg-orange-50 text-orange-900 border-orange-700",
        barColorHex: "#C2410C",
        modeLabel: "Trigger Risk",
        fillPct,
      };
    }
    if (card.score >= 25) {
      return {
        accentHex: "#B45309",
        badgeClasses: "bg-amber-50 text-amber-900 border-amber-700",
        barColorHex: "#B45309",
        modeLabel: "Trigger Risk",
        fillPct,
      };
    }
    return {
      accentHex: "#047857",
      badgeClasses: "bg-emerald-50 text-emerald-900 border-emerald-700",
      barColorHex: "#047857",
      modeLabel: "Trigger Risk",
      fillPct,
    };
  }

  // Suitability index: Good >= 75, Fair >= 50, Moderate >= 30, Poor < 30
  if (card.score >= 75) {
    return {
      accentHex: "#047857",
      badgeClasses: "bg-emerald-50 text-emerald-900 border-emerald-700",
      barColorHex: "#047857",
      modeLabel: "Suitability",
      fillPct,
    };
  }
  if (card.score >= 50) {
    return {
      accentHex: "#0F766E",
      badgeClasses: "bg-teal-50 text-teal-900 border-teal-700",
      barColorHex: "#0F766E",
      modeLabel: "Suitability",
      fillPct,
    };
  }
  if (card.score >= 30) {
    return {
      accentHex: "#B45309",
      badgeClasses: "bg-amber-50 text-amber-900 border-amber-700",
      barColorHex: "#B45309",
      modeLabel: "Suitability",
      fillPct,
    };
  }
  return {
    accentHex: "#B91C1C",
    badgeClasses: "bg-red-50 text-red-900 border-red-700",
    barColorHex: "#B91C1C",
    modeLabel: "Suitability",
    fillPct,
  };
}

function riskTierForScore(score: number): HealthOutlookTier {
  if (score >= 90) return "Extreme";
  if (score >= 75) return "Very High";
  if (score >= 50) return "High";
  if (score >= 25) return "Moderate";
  return "Low";
}

function suitabilityTierForScore(score: number): HealthOutlookTier {
  if (score >= 75) return "Good";
  if (score >= 50) return "Fair";
  if (score >= 30) return "Moderate";
  return "Poor";
}

/**
 * Derives a multi-day outlook series from `dailyForecast` for a selected Health & Activity card,
 * keeping Days 1–5 grounded in real AQ peaks and never fabricating unavailable pollen or >5d AQ.
 */
export function computeDailyHealthOutlook(
  card: HealthOutlookCard,
  dailyForecast: DailyForecastPoint[],
  standard: AqiStandard
): DailyHealthOutlookPoint[] {
  const aqDays = dailyForecast.slice(0, 5);
  const scaleNorm = standard === "INDIA_CPCB" ? 320 : 220;

  return aqDays.map((day, idx) => {
    const aqi = day.aqiPeak ?? 0;
    const pm25 = day.pm25Peak ?? 0;
    const gusts = day.gustMaxKmh;
    const precipProb = day.precipProbPct;
    const tempMax = day.tempMaxC;
    const tempMin = day.tempMinC;

    if (idx === 0) {
      return {
        dateIso: day.dateIso,
        dayLabel: day.dayLabel,
        score: Math.round(card.score),
        tier: card.tier,
        aqAvailable: day.aqAvailable,
      };
    }

    let score = card.score;
    const isRisk = card.category === "respiratory" || card.category === "allergen";

    switch (card.key) {
      case "asthma": {
        const coldStress = tempMin <= 8 ? 8 : 0;
        score = day.aqAvailable
          ? clamp(Math.round((pm25 / 150) * 65 + (aqi / scaleNorm) * 28 + coldStress), 5, 100)
          : card.score;
        break;
      }
      case "sinus_pressure": {
        const tempSwing = Math.max(0, tempMax - tempMin);
        score = clamp(
          Math.round((tempSwing / 16) * 24 + (precipProb / 100) * 22 + (pm25 / 180) * 35),
          6,
          100
        );
        break;
      }
      case "dust_dander": {
        const dryWind = precipProb < 20 && gusts >= 22 ? 15 : 0;
        score = day.aqAvailable
          ? clamp(Math.round((pm25 / 140) * 58 + dryWind + (gusts / 55) * 22), 5, 100)
          : clamp(Math.round(dryWind + (gusts / 55) * 35), 5, 100);
        break;
      }
      case "outdoor_running": {
        const heatPen = tempMax > 30 ? (tempMax - 30) * 3 : tempMin < 2 ? (2 - tempMin) * 2 : 0;
        score = clamp(
          Math.round(
            100 -
              (day.aqAvailable ? (aqi / scaleNorm) * 62 + (pm25 / 140) * 18 : 20) -
              (precipProb / 100) * 22 -
              heatPen
          ),
          5,
          100
        );
        break;
      }
      case "cycling": {
        const windPen = gusts > 40 ? 28 : gusts > 25 ? 14 : 0;
        score = clamp(
          Math.round(
            100 -
              (day.aqAvailable ? (aqi / scaleNorm) * 52 : 18) -
              windPen -
              (precipProb / 100) * 26
          ),
          5,
          100
        );
        break;
      }
      case "driving_visibility": {
        const hazePen = day.aqAvailable ? (pm25 >= 140 ? 32 : pm25 >= 65 ? 16 : 4) : 10;
        score = clamp(
          Math.round(100 - hazePen - (precipProb / 100) * 22 - (gusts >= 50 ? 15 : 0)),
          10,
          100
        );
        break;
      }
      case "window_airing": {
        score = clamp(
          Math.round(
            100 -
              (day.aqAvailable ? (pm25 / 90) * 60 : 25) -
              (precipProb >= 60 ? 20 : 0) -
              (tempMin < 3 ? 12 : 0)
          ),
          5,
          100
        );
        break;
      }
      case "pollen": {
        score = card.available === false ? 0 : card.score;
        break;
      }
    }

    return {
      dateIso: day.dateIso,
      dayLabel: day.dayLabel,
      score,
      tier: isRisk ? riskTierForScore(score) : suitabilityTierForScore(score),
      aqAvailable: day.aqAvailable,
    };
  });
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
  standard: AqiStandard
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

export type AtmosphereTone = "sunny" | "haze" | "smog" | "cloudy" | "night" | "rain";

export interface ResolveAtmosphereToneInput {
  conditionText?: string;
  aqi?: number;
  standard?: AqiStandard;
  inversionRisk?: InversionRisk;
  precipProbPct?: number;
  isDay?: boolean;
}

/**
 * Derives the One UI atmospheric backdrop tone from live weather, precipitation,
 * daylight state, and air quality severity.
 */
export function resolveAtmosphereTone(
  input?: ResolveAtmosphereToneInput | null,
): AtmosphereTone {
  if (!input) return "sunny";

  const condition = (input.conditionText ?? "").toLowerCase();
  const precip = input.precipProbPct ?? 0;
  const standard = input.standard ?? "US_EPA";
  const aqi = input.aqi ?? 0;
  const severeAqiThreshold = standard === "INDIA_CPCB" ? 201 : 151;
  const hazeAqiThreshold = standard === "INDIA_CPCB" ? 101 : 85;

  const isRainy =
    /\b(rain|drizzle|shower|thunder|storm|downpour|sleet)\b/.test(condition) ||
    precip >= 60;
  if (isRainy) return "rain";

  if (input.isDay === false || /\bnight\b/.test(condition)) {
    return "night";
  }

  if (
    input.inversionRisk === "severe" ||
    aqi >= severeAqiThreshold ||
    /\b(smog|smoke|ash)\b/.test(condition)
  ) {
    return "smog";
  }

  if (
    input.inversionRisk === "high" ||
    aqi >= hazeAqiThreshold ||
    /\b(haze|hazy|mist|dust|sand)\b/.test(condition)
  ) {
    return "haze";
  }

  if (/\b(cloud|overcast|fog)\b/.test(condition)) {
    return "cloudy";
  }

  return "sunny";
}

/**
 * Convenience adapter deriving the atmospheric backdrop tone directly from an AirQualityReport.
 */
export function resolveAtmosphereToneFromReport(
  report: Pick<
    AirQualityReport,
    "aqi" | "standard" | "inversionRisk" | "weather" | "hourlyForecast"
  > | null | undefined,
): AtmosphereTone {
  if (!report) return "sunny";
  return resolveAtmosphereTone({
    conditionText: report.weather.conditionText,
    aqi: report.aqi,
    standard: report.standard,
    inversionRisk: report.inversionRisk,
    precipProbPct: report.weather.precipitationProbPct,
    isDay: report.hourlyForecast[0]?.isDay,
  });
}
