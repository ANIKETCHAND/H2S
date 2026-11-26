import type {
  AqiStandard,
  HourlyForecastPoint,
  InversionRisk,
  PollutantKey,
  PollutantMetrics,
} from "@/types/contracts";
import {
  GAS_CONVERSION_25C,
  INDIA_CPCB_AQI_BREAKPOINTS,
  US_EPA_AQI_BREAKPOINTS,
  WHO_2021_AQG,
  type AqiBreakpoint,
} from "./constants";

export interface AqiComputationResult {
  aqi: number;
  category: string;
  dominantPollutant: PollutantKey;
  subIndices: Record<PollutantKey, number>;
}

export interface WhoExceedanceResult {
  pm25Ratio24h: number;
  pm25RatioAnnual: number;
  pm10Ratio24h: number;
  no2Ratio24h: number;
  o3Ratio8h: number;
  so2Ratio24h: number;
  coRatio24h: number;
  maxRatio24h: number;
  worstPollutant: PollutantKey;
  exceedsAny24h: boolean;
  summary: string;
}

export interface InversionAssessmentInput {
  pm25: number;
  pm10?: number;
  no2?: number;
  temperatureC?: number;
  windSpeedKmh?: number;
  boundaryLayerHeightM?: number;
  hourOfDay?: number;
}

export interface InversionAssessmentResult {
  risk: InversionRisk;
  score: number;
  reason: string;
}

export interface VentilationWindowSelection {
  windowLabel: string;
  startHourLabel: string;
  endHourLabel: string;
  avgPm25: number;
  avgAqi: number;
  openIndices: number[];
  shouldOpenWindows: boolean;
  reason: string;
}

export interface HealthAdvisoryInput {
  standard: AqiStandard;
  aqi: number;
  category: string;
  dominantPollutant: PollutantKey;
  inversionRisk: InversionRisk;
  pm25: number;
}

const POLLUTANT_KEYS: readonly PollutantKey[] = ["pm25", "pm10", "no2", "o3", "so2", "co"];

const POLLUTANT_LABELS: Readonly<Record<PollutantKey, string>> = {
  pm25: "PM2.5",
  pm10: "PM10",
  no2: "NO2",
  o3: "O3",
  so2: "SO2",
  co: "CO",
};

function sanitizeNonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

function truncateToDecimal(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.floor(Number((sanitizeNonNegative(value) * factor).toFixed(6))) / factor;
}

function roundToInteger(value: number): number {
  return Math.round(sanitizeNonNegative(value));
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(Number.isFinite(value) ? value * factor : 0) / factor;
}

function interpolateBreakpoints(
  concentration: number,
  breakpoints: readonly AqiBreakpoint[],
  capAtMaxIndex: boolean,
): number {
  const safeValue = sanitizeNonNegative(concentration);
  const first = breakpoints[0];
  const last = breakpoints[breakpoints.length - 1];
  if (!first || !last) {
    return 0;
  }

  for (const bp of breakpoints) {
    if (safeValue <= bp.cHigh) {
      const clamped = Math.max(bp.cLow, safeValue);
      if (bp.cHigh === bp.cLow) {
        return bp.iLow;
      }
      const raw = ((bp.iHigh - bp.iLow) / (bp.cHigh - bp.cLow)) * (clamped - bp.cLow) + bp.iLow;
      return Math.max(0, Math.round(raw));
    }
  }

  if (capAtMaxIndex) {
    return last.iHigh;
  }

  const slope = (last.iHigh - last.iLow) / (last.cHigh - last.cLow);
  const extended = slope * (safeValue - last.cLow) + last.iLow;
  return Math.max(last.iHigh, Math.round(extended));
}

function categoryForUsEpaAqi(aqi: number): string {
  if (aqi <= 50) return "Good";
  if (aqi <= 100) return "Moderate";
  if (aqi <= 150) return "Unhealthy for Sensitive Groups";
  if (aqi <= 200) return "Unhealthy";
  if (aqi <= 300) return "Very Unhealthy";
  return "Hazardous";
}

function categoryForIndiaCpcbAqi(aqi: number): string {
  if (aqi <= 50) return "Good";
  if (aqi <= 100) return "Satisfactory";
  if (aqi <= 200) return "Moderately Polluted";
  if (aqi <= 300) return "Poor";
  if (aqi <= 400) return "Very Poor";
  return "Severe";
}

function aggregateSubIndices(
  subIndices: Record<PollutantKey, number>,
  categorizer: (aqi: number) => string,
): AqiComputationResult {
  let maxAqi = -1;
  let dominantPollutant: PollutantKey = "pm25";

  for (const key of POLLUTANT_KEYS) {
    const val = subIndices[key];
    if (val > maxAqi) {
      maxAqi = val;
      dominantPollutant = key;
    }
  }

  const finalAqi = Math.max(0, maxAqi);
  return {
    aqi: finalAqi,
    category: categorizer(finalAqi),
    dominantPollutant,
    subIndices,
  };
}

/**
 * Computes US EPA May 2024 AQI from pollutant concentrations (all input fields in ug/m3).
 * Gas concentrations are converted from ug/m3 at 25 C / 1 atm to ppb (NO2, O3, SO2) or ppm (CO).
 */
export function computeUsEpaAqi(pollutants: PollutantMetrics): AqiComputationResult {
  const pm25Trunc = truncateToDecimal(pollutants.pm25, 1);
  const pm10Trunc = truncateToDecimal(pollutants.pm10, 0);
  const no2Ppb = truncateToDecimal(pollutants.no2 / GAS_CONVERSION_25C.no2UgM3PerPpb, 0);
  const o3Ppb = truncateToDecimal(pollutants.o3 / GAS_CONVERSION_25C.o3UgM3PerPpb, 0);
  const so2Ppb = truncateToDecimal(pollutants.so2 / GAS_CONVERSION_25C.so2UgM3PerPpb, 0);
  const coPpm = truncateToDecimal(pollutants.co / GAS_CONVERSION_25C.coUgM3PerPpm, 1);

  const subIndices: Record<PollutantKey, number> = {
    pm25: interpolateBreakpoints(pm25Trunc, US_EPA_AQI_BREAKPOINTS.pm25, false),
    pm10: interpolateBreakpoints(pm10Trunc, US_EPA_AQI_BREAKPOINTS.pm10, false),
    no2: interpolateBreakpoints(no2Ppb, US_EPA_AQI_BREAKPOINTS.no2, false),
    o3: interpolateBreakpoints(o3Ppb, US_EPA_AQI_BREAKPOINTS.o3, false),
    so2: interpolateBreakpoints(so2Ppb, US_EPA_AQI_BREAKPOINTS.so2, false),
    co: interpolateBreakpoints(coPpm, US_EPA_AQI_BREAKPOINTS.co, false),
  };

  return aggregateSubIndices(subIndices, categoryForUsEpaAqi);
}

/**
 * Computes India CPCB National Air Quality Index (0-500) from pollutant concentrations (all inputs in ug/m3).
 * CO is converted from ug/m3 to mg/m3 (dividing by 1000) before breakpoint evaluation.
 */
export function computeIndiaCpcbAqi(pollutants: PollutantMetrics): AqiComputationResult {
  const pm25Rounded = roundToInteger(pollutants.pm25);
  const pm10Rounded = roundToInteger(pollutants.pm10);
  const no2Rounded = roundToInteger(pollutants.no2);
  const o3Rounded = roundToInteger(pollutants.o3);
  const so2Rounded = roundToInteger(pollutants.so2);
  const coMgM3 = roundTo(sanitizeNonNegative(pollutants.co) / GAS_CONVERSION_25C.coUgM3PerMgM3, 1);

  const subIndices: Record<PollutantKey, number> = {
    pm25: interpolateBreakpoints(pm25Rounded, INDIA_CPCB_AQI_BREAKPOINTS.pm25, true),
    pm10: interpolateBreakpoints(pm10Rounded, INDIA_CPCB_AQI_BREAKPOINTS.pm10, true),
    no2: interpolateBreakpoints(no2Rounded, INDIA_CPCB_AQI_BREAKPOINTS.no2, true),
    o3: interpolateBreakpoints(o3Rounded, INDIA_CPCB_AQI_BREAKPOINTS.o3, true),
    so2: interpolateBreakpoints(so2Rounded, INDIA_CPCB_AQI_BREAKPOINTS.so2, true),
    co: interpolateBreakpoints(coMgM3, INDIA_CPCB_AQI_BREAKPOINTS.co, true),
  };

  return aggregateSubIndices(subIndices, categoryForIndiaCpcbAqi);
}

/**
 * Evaluates pollutant levels against WHO 2021 Air Quality Guidelines (all inputs in ug/m3).
 */
export function computeWhoExceedance(pollutants: PollutantMetrics): WhoExceedanceResult {
  const pm25 = sanitizeNonNegative(pollutants.pm25);
  const pm10 = sanitizeNonNegative(pollutants.pm10);
  const no2 = sanitizeNonNegative(pollutants.no2);
  const o3 = sanitizeNonNegative(pollutants.o3);
  const so2 = sanitizeNonNegative(pollutants.so2);
  const co = sanitizeNonNegative(pollutants.co);

  const pm25Ratio24h = roundTo(pm25 / WHO_2021_AQG.pm25.guideline24hUgM3, 2);
  const pm25RatioAnnual = roundTo(pm25 / WHO_2021_AQG.pm25.guidelineAnnualUgM3, 2);
  const pm10Ratio24h = roundTo(pm10 / WHO_2021_AQG.pm10.guideline24hUgM3, 2);
  const no2Ratio24h = roundTo(no2 / WHO_2021_AQG.no2.guideline24hUgM3, 2);
  const o3Ratio8h = roundTo(o3 / WHO_2021_AQG.o3.guideline8hPeakUgM3, 2);
  const so2Ratio24h = roundTo(so2 / WHO_2021_AQG.so2.guideline24hUgM3, 2);
  const coRatio24h = roundTo(co / WHO_2021_AQG.co.guideline24hUgM3, 2);

  const ratios: ReadonlyArray<{ key: PollutantKey; ratio: number }> = [
    { key: "pm25", ratio: pm25Ratio24h },
    { key: "pm10", ratio: pm10Ratio24h },
    { key: "no2", ratio: no2Ratio24h },
    { key: "o3", ratio: o3Ratio8h },
    { key: "so2", ratio: so2Ratio24h },
    { key: "co", ratio: coRatio24h },
  ];

  let maxRatio24h = 0;
  let worstPollutant: PollutantKey = "pm25";
  for (const item of ratios) {
    if (item.ratio > maxRatio24h) {
      maxRatio24h = item.ratio;
      worstPollutant = item.key;
    }
  }

  const exceedsAny24h = maxRatio24h > 1;
  const summary = exceedsAny24h
    ? `${POLLUTANT_LABELS[worstPollutant]} is ${maxRatio24h.toFixed(1)}x the WHO 2021 24-hour guideline (PM2.5 is ${pm25Ratio24h.toFixed(1)}x the 15 ug/m3 limit).`
    : "All measured pollutants are within WHO 2021 short-term Air Quality Guidelines.";

  return {
    pm25Ratio24h,
    pm25RatioAnnual,
    pm10Ratio24h,
    no2Ratio24h,
    o3Ratio8h,
    so2Ratio24h,
    coRatio24h,
    maxRatio24h,
    worstPollutant,
    exceedsAny24h,
    summary,
  };
}

/**
 * Assesses winter/nocturnal atmospheric inversion trapping risk from boundary layer height,
 * wind speed, temperature, and surface particulate/NO2 buildup.
 */
export function assessInversionRisk(input: InversionAssessmentInput): InversionAssessmentResult {
  const pm25 = sanitizeNonNegative(input.pm25);
  const no2 = input.no2 !== undefined ? sanitizeNonNegative(input.no2) : undefined;
  const wind =
    input.windSpeedKmh !== undefined && Number.isFinite(input.windSpeedKmh)
      ? Math.max(0, input.windSpeedKmh)
      : undefined;
  const blh =
    input.boundaryLayerHeightM !== undefined && Number.isFinite(input.boundaryLayerHeightM)
      ? Math.max(0, input.boundaryLayerHeightM)
      : undefined;
  const temp =
    input.temperatureC !== undefined && Number.isFinite(input.temperatureC)
      ? input.temperatureC
      : undefined;

  let score = 0;
  const drivers: string[] = [];

  if (blh !== undefined) {
    if (blh < 120) {
      score += 45;
      drivers.push(`very shallow mixing layer (${Math.round(blh)} m)`);
    } else if (blh < 250) {
      score += 32;
      drivers.push(`shallow boundary layer (${Math.round(blh)} m)`);
    } else if (blh < 450) {
      score += 18;
      drivers.push(`compressed mixing height (${Math.round(blh)} m)`);
    } else if (blh < 700) {
      score += 8;
    }
  } else if (
    input.hourOfDay !== undefined &&
    (input.hourOfDay >= 21 || input.hourOfDay <= 8)
  ) {
    score += 18;
    drivers.push("nocturnal/early-morning thermal stability");
  } else {
    score += 8;
  }

  if (wind !== undefined) {
    if (wind < 4) {
      score += 30;
      drivers.push(`near-calm winds (${wind.toFixed(1)} km/h)`);
    } else if (wind < 8) {
      score += 22;
      drivers.push(`stagnant winds (${wind.toFixed(1)} km/h)`);
    } else if (wind < 14) {
      score += 12;
      drivers.push(`light dispersion winds (${wind.toFixed(1)} km/h)`);
    } else if (wind < 20) {
      score += 4;
    }
  } else {
    score += 8;
  }

  if (pm25 >= 150) {
    score += 25;
    drivers.push(`heavy PM2.5 accumulation (${Math.round(pm25)} ug/m3)`);
  } else if (pm25 >= 90) {
    score += 20;
    drivers.push(`elevated PM2.5 trapping (${Math.round(pm25)} ug/m3)`);
  } else if (pm25 >= 55) {
    score += 14;
    drivers.push(`accumulating PM2.5 (${Math.round(pm25)} ug/m3)`);
  } else if (pm25 >= 35) {
    score += 8;
  } else if (pm25 >= 15) {
    score += 3;
  }

  if (no2 !== undefined && no2 >= 80) {
    score += 5;
    drivers.push(`trapped traffic NO2 (${Math.round(no2)} ug/m3)`);
  }

  if (temp !== undefined) {
    if (temp <= 5) {
      score += 10;
      drivers.push(`cold surface air (${temp.toFixed(1)} C)`);
    } else if (temp <= 14) {
      score += 5;
    }
  }

  const clampedScore = Math.min(100, Math.max(0, Math.round(score)));
  let risk: InversionRisk = "low";
  if (clampedScore >= 82) {
    risk = "severe";
  } else if (clampedScore >= 50) {
    risk = "high";
  } else if (clampedScore >= 25) {
    risk = "moderate";
  }

  const reason =
    drivers.length > 0
      ? `${risk.toUpperCase()} inversion trapping driven by ${drivers.join(", ")}.`
      : "Active atmospheric mixing and wind dispersion keep surface pollution trapping low.";

  return {
    risk,
    score: clampedScore,
    reason,
  };
}

function inversionPenalty(risk: InversionRisk): number {
  switch (risk) {
    case "low":
      return 0;
    case "moderate":
      return 10;
    case "high":
      return 28;
    case "severe":
      return 55;
  }
}

/**
 * Selects the cleanest contiguous multi-hour window from an hourly forecast for natural ventilation.
 */
export function selectBestVentilationWindow(
  hourlyForecast: ReadonlyArray<HourlyForecastPoint>,
): VentilationWindowSelection {
  if (hourlyForecast.length === 0) {
    return {
      windowLabel: "Keep windows closed; hourly forecast unavailable",
      startHourLabel: "",
      endHourLabel: "",
      avgPm25: 0,
      avgAqi: 0,
      openIndices: [],
      shouldOpenWindows: false,
      reason: "No hourly forecast data is available to identify a safe ventilation window.",
    };
  }

  const windowSize = Math.min(3, hourlyForecast.length);
  let bestStart = 0;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestAvgPm25 = 0;
  let bestAvgAqi = 0;
  let bestHasSevereInversion = false;

  for (let start = 0; start <= hourlyForecast.length - windowSize; start++) {
    let sumPm25 = 0;
    let sumAqi = 0;
    let sumScore = 0;
    let hasSevere = false;

    for (let offset = 0; offset < windowSize; offset++) {
      const point = hourlyForecast[start + offset];
      if (!point) continue;

      const safePm25 = sanitizeNonNegative(point.pm25);
      const safeAqi = sanitizeNonNegative(point.aqi);
      const windBonus =
        point.windSpeedKmh !== undefined && Number.isFinite(point.windSpeedKmh)
          ? Math.min(18, Math.max(0, point.windSpeedKmh)) * 0.6
          : 0;
      const blhBonus =
        point.boundaryLayerHeightM !== undefined && Number.isFinite(point.boundaryLayerHeightM)
          ? Math.min(1000, Math.max(0, point.boundaryLayerHeightM)) * 0.015
          : 0;

      if (point.inversionRisk === "severe") {
        hasSevere = true;
      }

      sumPm25 += safePm25;
      sumAqi += safeAqi;
      sumScore += safePm25 + inversionPenalty(point.inversionRisk) - windBonus - blhBonus;
    }

    const avgScore = sumScore / windowSize;
    if (avgScore < bestScore) {
      bestScore = avgScore;
      bestStart = start;
      bestAvgPm25 = sumPm25 / windowSize;
      bestAvgAqi = sumAqi / windowSize;
      bestHasSevereInversion = hasSevere;
    }
  }

  const startPoint = hourlyForecast[bestStart];
  const endPoint = hourlyForecast[bestStart + windowSize - 1];
  const startHourLabel = startPoint?.hourLabel ?? "00:00";
  const endHourLabel = endPoint?.hourLabel ?? startHourLabel;
  const roundedPm25 = Math.round(bestAvgPm25);
  const roundedAqi = Math.round(bestAvgAqi);

  // Recommend opening windows only when the cleanest window is at or below moderate/acceptable PM2.5
  // and not locked inside a severe inversion episode.
  const shouldOpenWindows = bestAvgPm25 <= 60 && !bestHasSevereInversion;
  const openIndices = shouldOpenWindows
    ? Array.from({ length: windowSize }, (_, idx) => bestStart + idx)
    : [];

  const rangeText =
    startHourLabel === endHourLabel ? startHourLabel : `${startHourLabel}–${endHourLabel}`;

  const windowLabel = shouldOpenWindows
    ? `${rangeText} (~${roundedPm25} ug/m3 PM2.5, AQI ${roundedAqi})`
    : `Seal windows; lowest dip ${rangeText} (~${roundedPm25} ug/m3 PM2.5)`;

  const reason = shouldOpenWindows
    ? `Best atmospheric dispersion occurs during ${rangeText}, averaging ${roundedPm25} ug/m3 PM2.5 (AQI ${roundedAqi}).`
    : `Even during the ${rangeText} dip, PM2.5 averages ${roundedPm25} ug/m3; keep windows sealed and rely on HEPA or Corsi-Rosenthal filtration.`;

  return {
    windowLabel,
    startHourLabel,
    endHourLabel,
    avgPm25: roundTo(bestAvgPm25, 1),
    avgAqi: roundedAqi,
    openIndices,
    shouldOpenWindows,
    reason,
  };
}

/**
 * Generates a concise public health advisory grounded in standard, AQI, dominant pollutant, and inversion risk.
 */
export function buildHealthAdvisory(input: HealthAdvisoryInput): string {
  const standardLabel = input.standard === "INDIA_CPCB" ? "India CPCB NAQI" : "US EPA AQI";
  const pollutantLabel = POLLUTANT_LABELS[input.dominantPollutant];
  const pm25Rounded = Math.round(sanitizeNonNegative(input.pm25));
  const aqiRounded = Math.round(sanitizeNonNegative(input.aqi));

  const isSevere =
    aqiRounded >= 301 ||
    (input.standard === "US_EPA" && aqiRounded >= 201) ||
    input.inversionRisk === "severe";
  const isUnhealthy =
    aqiRounded >= 151 || (input.standard === "INDIA_CPCB" && aqiRounded >= 201);
  const isModerateSensitive = aqiRounded >= 101;

  if (isSevere) {
    return `${standardLabel} ${aqiRounded} (${input.category}; primary driver ${pollutantLabel}, PM2.5 ${pm25Rounded} ug/m3). Avoid outdoor exertion, keep windows sealed, run HEPA/MERV-13 filtration continuously, and wear a well-fitted N95/KN95 mask outdoors.`;
  }

  if (isUnhealthy) {
    return `${standardLabel} ${aqiRounded} (${input.category}; primary driver ${pollutantLabel}, PM2.5 ${pm25Rounded} ug/m3). Children, older adults, pregnant individuals, and anyone with asthma/COPD should stay indoors during peak smog and use N95/KN95 masks if commuting.`;
  }

  if (isModerateSensitive) {
    return `${standardLabel} ${aqiRounded} (${input.category}; primary driver ${pollutantLabel}, PM2.5 ${pm25Rounded} ug/m3). Sensitive groups should shorten vigorous outdoor activity, watch for ${input.inversionRisk} inversion trapping, and ventilate only during the cleanest midday window.`;
  }

  return `${standardLabel} ${aqiRounded} (${input.category}; primary driver ${pollutantLabel}, PM2.5 ${pm25Rounded} ug/m3). Air quality is generally acceptable; ventilate indoors when winds are steady and avoid indoor combustion smoke.`;
}
