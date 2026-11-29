import type {
  HealthOutlookCard,
  HealthOutlookTier,
  IndoorComfortLabel,
  InversionRisk,
  PollenSummary,
  PressureTendency,
} from "@/types/contracts";
import { clamp, clampNonNegative, roundTo } from "@/utils/math";

const MAGNUS_A = 17.625;
const MAGNUS_B = 243.04;

function saturationVaporPressureHpa(tempC: number): number {
  const safeTemp = Number.isFinite(tempC) ? clamp(tempC, -80, 60) : 15;
  return 6.1094 * Math.exp((MAGNUS_A * safeTemp) / (safeTemp + MAGNUS_B));
}

/**
 * Computes outdoor dew point temperature (°C) from ambient temperature (°C) and relative humidity (%)
 * using the Alduchov–Eskridge Magnus formulation.
 */
export function computeDewPointC(tempC: number, humidityPct: number): number {
  const safeT = Number.isFinite(tempC) ? clamp(tempC, -80, 60) : 15;
  const safeRh = Number.isFinite(humidityPct) ? clamp(humidityPct, 1, 100) : 50;
  const gamma = Math.log(safeRh / 100) + (MAGNUS_A * safeT) / (MAGNUS_B + safeT);
  const td = (MAGNUS_B * gamma) / (MAGNUS_A - gamma);
  return roundTo(td, 1);
}

/**
 * Computes RealFeel Shade temperature (°C) by removing direct solar irradiance thermal load
 * from apparent temperature when outdoors during daytime.
 */
export function computeFeelsLikeShade(
  apparentTempC: number,
  shortwaveRadiationWm2?: number,
  isDay?: boolean
): number {
  const safeApparent = Number.isFinite(apparentTempC) ? apparentTempC : 15;
  if (isDay === false) {
    return roundTo(safeApparent, 1);
  }
  const rad =
    typeof shortwaveRadiationWm2 === "number" && Number.isFinite(shortwaveRadiationWm2)
      ? clamp(shortwaveRadiationWm2, 0, 1300)
      : 0;
  if (rad <= 10) {
    return roundTo(safeApparent, 1);
  }
  const solarWarmthDeltaC = Math.min(7.5, rad * 0.006);
  return roundTo(safeApparent - solarWarmthDeltaC, 1);
}

/**
 * Estimates indoor relative humidity (%) when outdoor air with `outdoorDewPointC` equilibrates
 * to `targetIndoorTempC` (default 21 °C) using conservation of absolute water vapor pressure.
 */
export function computeIndoorHumidityEstimate(
  outdoorDewPointC: number,
  targetIndoorTempC = 21
): { indoorHumidityEstPct: number; indoorComfortLabel: IndoorComfortLabel } {
  const safeTd = Number.isFinite(outdoorDewPointC) ? clamp(outdoorDewPointC, -60, 40) : 8;
  const safeTarget = Number.isFinite(targetIndoorTempC)
    ? clamp(targetIndoorTempC, 10, 35)
    : 21;

  const esOutdoor = saturationVaporPressureHpa(safeTd);
  const esIndoor = saturationVaporPressureHpa(safeTarget);
  const rawPct = esIndoor > 0 ? (esOutdoor / esIndoor) * 100 : 45;
  const indoorHumidityEstPct = Math.round(clamp(rawPct, 0, 100));

  let indoorComfortLabel: IndoorComfortLabel = "Ideal";
  if (indoorHumidityEstPct < 30) {
    indoorComfortLabel = "Dry";
  } else if (indoorHumidityEstPct > 60) {
    indoorComfortLabel = "Humid";
  }

  return { indoorHumidityEstPct, indoorComfortLabel };
}

/**
 * Estimates cloud base / ceiling height (meters) using Espy's Lifting Condensation Level (`125 * (T - Td)`),
 * returning `null` (unlimited ceiling) when low + mid cloud cover is under 20%.
 */
export function computeCloudCeilingM(
  tempC: number,
  dewPointC: number,
  cloudCoverLowPct?: number,
  cloudCoverMidPct?: number
): number | null {
  const low =
    typeof cloudCoverLowPct === "number" && Number.isFinite(cloudCoverLowPct)
      ? clamp(cloudCoverLowPct, 0, 100)
      : 0;
  const mid =
    typeof cloudCoverMidPct === "number" && Number.isFinite(cloudCoverMidPct)
      ? clamp(cloudCoverMidPct, 0, 100)
      : 0;

  if (low + mid < 20) {
    return null;
  }

  const safeT = Number.isFinite(tempC) ? tempC : 15;
  const safeTd = Number.isFinite(dewPointC) ? dewPointC : safeT - 4;
  const spread = Math.max(0, safeT - safeTd);
  const espyMeters = 125 * spread;

  // When only mid-level clouds dominate with minimal low clouds, ceiling sits higher
  const adjustedMeters =
    low < 10 && mid >= 20 ? Math.max(espyMeters, 2100) : espyMeters;

  return Math.round(clamp(adjustedMeters, 50, 12000));
}

/**
 * Determines 3-hour barometric pressure tendency (`rising` >= +1.0 hPa, `falling` <= -1.0 hPa, else `steady`).
 */
export function computePressureTendency(
  currentMslHpa: number,
  previous3hMslHpa?: number
): PressureTendency {
  if (
    !Number.isFinite(currentMslHpa) ||
    typeof previous3hMslHpa !== "number" ||
    !Number.isFinite(previous3hMslHpa)
  ) {
    return "steady";
  }
  const delta = currentMslHpa - previous3hMslHpa;
  if (delta >= 1.0) return "rising";
  if (delta <= -1.0) return "falling";
  return "steady";
}

/**
 * Computes an AccuLumen-style 0–10 solar brightness index from global horizontal shortwave irradiance
 * and cloud cover fraction.
 */
export function computeSolarBrightnessIndex(
  shortwaveRadiationWm2?: number,
  cloudCoverPct?: number,
  isDay?: boolean
): number {
  if (isDay === false) {
    return 0;
  }
  const safeCloud =
    typeof cloudCoverPct === "number" && Number.isFinite(cloudCoverPct)
      ? clamp(cloudCoverPct, 0, 100)
      : undefined;

  if (
    typeof shortwaveRadiationWm2 === "number" &&
    Number.isFinite(shortwaveRadiationWm2)
  ) {
    const rad = clamp(shortwaveRadiationWm2, 0, 1200);
    // Open-Meteo shortwave_radiation already accounts for cloud attenuation; scale peak ~950 W/m2 -> 10
    const raw = (rad / 950) * 10;
    return roundTo(clamp(raw, 0, 10), 1);
  }

  if (safeCloud !== undefined) {
    const estimated = 8.5 * (1 - 0.78 * (safeCloud / 100));
    return roundTo(clamp(estimated, 0, 10), 1);
  }

  return isDay === true ? 6.0 : 4.0;
}

/**
 * Returns whether coordinates fall inside the Copernicus CAMS European pollen domain.
 */
export function isInEuropeanCamsDomain(lat: number, lon: number): boolean {
  return lat >= 30 && lat <= 72 && lon >= -25 && lon <= 45;
}

export interface HealthAndActivityOutlookInput {
  lat: number;
  lon: number;
  usEpaAqi: number;
  pm25: number;
  pm10: number;
  no2: number;
  o3: number;
  so2: number;
  dust?: number;
  aerosolOpticalDepth?: number;
  inversionRisk: InversionRisk;
  temperatureC: number;
  feelsLikeC: number;
  humidityPct: number;
  dewPointC?: number;
  windSpeedKmh: number;
  windGustsKmh?: number;
  visibilityKm?: number;
  precipProbPct?: number;
  precipMm?: number;
  thunderstormProbPct?: number;
  pressureTendency?: PressureTendency;
  pressureDelta3hHpa?: number;
  pollen?: PollenSummary;
}

export function riskTierForScore(score: number): HealthOutlookTier {
  if (score >= 90) return "Extreme";
  if (score >= 75) return "Very High";
  if (score >= 50) return "High";
  if (score >= 25) return "Moderate";
  return "Low";
}

export function suitabilityTierForScore(score: number): HealthOutlookTier {
  if (score >= 75) return "Good";
  if (score >= 50) return "Fair";
  if (score >= 30) return "Moderate";
  return "Poor";
}

function computePollenOutlookCard(
  lat: number,
  lon: number,
  pollen?: PollenSummary
): HealthOutlookCard {
  const inEurope = isInEuropeanCamsDomain(lat, lon);
  const species: Array<{ name: string; val: number | undefined }> = [
    { name: "Alder", val: pollen?.alder },
    { name: "Birch", val: pollen?.birch },
    { name: "Grass", val: pollen?.grass },
    { name: "Mugwort", val: pollen?.mugwort },
    { name: "Olive", val: pollen?.olive },
    { name: "Ragweed", val: pollen?.ragweed },
  ];

  const finiteSpecies = species.filter(
    (s): s is { name: string; val: number } =>
      typeof s.val === "number" && Number.isFinite(s.val) && s.val >= 0
  );

  const firstSpecies = finiteSpecies[0];
  if (pollen?.available && firstSpecies) {
    let peakVal = 0;
    let peakName = pollen.dominantType ?? firstSpecies.name;
    let totalGrains = 0;
    for (const item of finiteSpecies) {
      totalGrains += item.val;
      if (item.val > peakVal) {
        peakVal = item.val;
        peakName = item.name;
      }
    }

    const score = Math.round(clamp((peakVal / 180) * 85 + (totalGrains / 300) * 15, 0, 100));
    const tier = riskTierForScore(score);
    const reason =
      peakVal >= 1
        ? `CAMS Europe peak: ${peakName} pollen ${roundTo(peakVal, 1)} grains/m3.`
        : "CAMS Europe pollen counts are negligible (< 1 grain/m3).";

    return {
      key: "pollen",
      label: "Pollen & Allergens",
      category: "allergen",
      tier,
      score,
      reason,
      available: true,
      note: pollen.note,
    };
  }

  const outsideEuNote =
    "Open-Meteo CAMS pollen forecasts cover Europe only (no live pollen grain station telemetry at these coordinates); monitor Dust & Dander and PM10.";
  const euMissingNote =
    "CAMS European pollen feed is unavailable for this lookup; monitor Dust & Dander and PM10 instead.";

  return {
    key: "pollen",
    label: "Pollen & Allergens",
    category: "allergen",
    tier: "Low",
    score: 0,
    reason: inEurope
      ? "Live CAMS pollen grain data unavailable for this reading."
      : "Pollen data unavailable outside Europe (EU-only CAMS domain).",
    available: false,
    note: pollen?.note ?? (inEurope ? euMissingNote : outsideEuNote),
  };
}

/**
 * Derives 8 deterministic AccuWeather-grade Health & Activity Outlook cards
 * (`asthma`, `sinus_pressure`, `dust_dander`, `outdoor_running`, `cycling`,
 * `driving_visibility`, `window_airing`, `pollen`) strictly from real atmospheric telemetry.
 */
export function computeHealthAndActivityOutlook(
  input: HealthAndActivityOutlookInput
): HealthOutlookCard[] {
  const pm25 = clampNonNegative(input.pm25);
  const pm10 = clampNonNegative(input.pm10);
  const no2 = clampNonNegative(input.no2);
  const o3 = clampNonNegative(input.o3);
  const so2 = clampNonNegative(input.so2);
  const aqi = clampNonNegative(input.usEpaAqi);
  const dust = clampNonNegative(input.dust, 0);
  const aod = clampNonNegative(input.aerosolOpticalDepth, 0);
  const wind = clampNonNegative(input.windSpeedKmh);
  const gusts = clampNonNegative(input.windGustsKmh, wind);
  const precipProb = clamp(input.precipProbPct ?? 0, 0, 100);
  const precipMm = clampNonNegative(input.precipMm, 0);
  const thunderProb = clamp(input.thunderstormProbPct ?? 0, 0, 100);
  const humidity = clamp(input.humidityPct, 0, 100);
  const visibilityKm =
    typeof input.visibilityKm === "number" && Number.isFinite(input.visibilityKm)
      ? clampNonNegative(input.visibilityKm)
      : undefined;

  // 1. Asthma Trigger Index
  const invBonus =
    input.inversionRisk === "severe"
      ? 18
      : input.inversionRisk === "high"
        ? 12
        : input.inversionRisk === "moderate"
          ? 6
          : 0;
  const coldDryIrritant =
    input.temperatureC <= 8 || humidity < 28 || humidity > 88 ? 8 : 0;
  const asthmaScore = Math.round(
    clamp(
      (pm25 / 150) * 55 +
        (o3 / 160) * 18 +
        (no2 / 120) * 15 +
        (so2 / 80) * 8 +
        invBonus +
        coldDryIrritant,
      0,
      100
    )
  );
  const asthmaCard: HealthOutlookCard = {
    key: "asthma",
    label: "Asthma & Airway",
    category: "respiratory",
    tier: riskTierForScore(asthmaScore),
    score: asthmaScore,
    reason: `PM2.5 ${Math.round(pm25)} ug/m3, O3 ${Math.round(o3)} ug/m3, ${input.inversionRisk} inversion trapping.`,
    available: true,
  };

  // 2. Sinus Pressure Index
  const absPressureDelta = Math.abs(input.pressureDelta3hHpa ?? 0);
  const pressureJump =
    absPressureDelta >= 2.0
      ? 36
      : input.pressureTendency === "falling" || input.pressureTendency === "rising"
        ? 24
        : 8;
  const humidityStress =
    humidity < 30 ? (30 - humidity) * 0.9 : humidity > 75 ? (humidity - 75) * 0.9 : 4;
  const coarseIrritant = (pm10 / 250) * 24 + (dust / 120) * 14;
  const sinusScore = Math.round(
    clamp(pressureJump + humidityStress + coarseIrritant, 0, 100)
  );
  const tendencyText = input.pressureTendency ?? "steady";
  const sinusCard: HealthOutlookCard = {
    key: "sinus_pressure",
    label: "Sinus Pressure",
    category: "respiratory",
    tier: riskTierForScore(sinusScore),
    score: sinusScore,
    reason: `Barometric trend ${tendencyText}, ${Math.round(humidity)}% RH, PM10 ${Math.round(pm10)} ug/m3.`,
    available: true,
  };

  // 3. Dust & Dander Index
  const dryResuspensionBonus = precipProb < 20 && gusts >= 22 ? 12 : 0;
  const dustScore = Math.round(
    clamp(
      (pm10 / 220) * 48 +
        (dust / 120) * 30 +
        (aod / 1.2) * 16 +
        dryResuspensionBonus,
      0,
      100
    )
  );
  const dustCard: HealthOutlookCard = {
    key: "dust_dander",
    label: "Dust & Dander",
    category: "allergen",
    tier: riskTierForScore(dustScore),
    score: dustScore,
    reason:
      dust > 0 || aod > 0
        ? `Coarse PM10 ${Math.round(pm10)} ug/m3, CAMS dust ${Math.round(dust)} ug/m3 (AOD ${aod.toFixed(2)}).`
        : `Coarse PM10 ${Math.round(pm10)} ug/m3 with ${Math.round(gusts)} km/h gusts.`,
    available: true,
  };

  // 4. Outdoor Running Suitability (higher = better)
  const thermalPenalty =
    input.feelsLikeC > 30
      ? (input.feelsLikeC - 30) * 3.5
      : input.feelsLikeC < 2
        ? (2 - input.feelsLikeC) * 2.5
        : 0;
  const runScore = Math.round(
    clamp(
      100 -
        (aqi / 220) * 65 -
        (pm25 / 120) * 20 -
        (precipProb / 100) * 20 -
        (gusts > 35 ? (gusts - 35) * 0.8 : 0) -
        thermalPenalty,
      0,
      100
    )
  );
  const runCard: HealthOutlookCard = {
    key: "outdoor_running",
    label: "Outdoor Running",
    category: "activity",
    tier: suitabilityTierForScore(runScore),
    score: runScore,
    reason:
      runScore < 50
        ? `Elevated respiratory load (EPA AQI ${Math.round(aqi)}, PM2.5 ${Math.round(pm25)} ug/m3); train indoors.`
        : `Favorable breathing load (EPA AQI ${Math.round(aqi)}, feels like ${roundTo(input.feelsLikeC, 1)} C).`,
    available: true,
  };

  // 5. Cycling Suitability
  const windPenalty = gusts > 45 ? 35 : gusts > 28 ? 18 : wind > 20 ? 8 : 0;
  const visPenalty =
    visibilityKm !== undefined && visibilityKm < 2.5
      ? 26
      : visibilityKm !== undefined && visibilityKm < 5
        ? 12
        : 0;
  const cycleScore = Math.round(
    clamp(
      100 -
        (aqi / 240) * 52 -
        (no2 / 150) * 15 -
        windPenalty -
        visPenalty -
        (precipMm > 1 || precipProb >= 60 ? 25 : (precipProb / 100) * 12),
      0,
      100
    )
  );
  const cycleCard: HealthOutlookCard = {
    key: "cycling",
    label: "Cycling",
    category: "activity",
    tier: suitabilityTierForScore(cycleScore),
    score: cycleScore,
    reason: `Wind ${Math.round(wind)} km/h (gusts ${Math.round(gusts)} km/h), EPA AQI ${Math.round(aqi)}, ${precipProb}% rain chance.`,
    available: true,
  };

  // 6. Driving Visibility & Safety
  const visScorePenalty =
    visibilityKm === undefined
      ? pm25 >= 150
        ? 28
        : pm25 >= 60
          ? 12
          : 0
      : visibilityKm < 1
        ? 65
        : visibilityKm < 3
          ? 40
          : visibilityKm < 6
            ? 18
            : 0;
  const weatherRoadPenalty =
    (precipMm >= 4 ? 25 : precipMm >= 0.5 ? 12 : (precipProb / 100) * 10) +
    (thunderProb >= 50 ? 20 : 0) +
    (gusts >= 55 ? 15 : 0);
  const drivingScore = Math.round(clamp(100 - visScorePenalty - weatherRoadPenalty, 0, 100));
  const drivingCard: HealthOutlookCard = {
    key: "driving_visibility",
    label: "Driving Visibility",
    category: "activity",
    tier: suitabilityTierForScore(drivingScore),
    score: drivingScore,
    reason:
      visibilityKm !== undefined
        ? `Surface visibility ${visibilityKm.toFixed(1)} km with ${Math.round(precipProb)}% precip risk.`
        : `Smog haze (PM2.5 ${Math.round(pm25)} ug/m3) and ${Math.round(precipProb)}% precip risk.`,
    available: true,
  };

  // 7. Window Airing Suitability
  const td = input.dewPointC ?? computeDewPointC(input.temperatureC, humidity);
  const dampOrColdPenalty =
    td >= 20 ? 20 : input.temperatureC < 3 ? 18 : precipProb >= 60 ? 20 : 0;
  const invWindowPenalty =
    input.inversionRisk === "severe"
      ? 35
      : input.inversionRisk === "high"
        ? 22
        : input.inversionRisk === "moderate"
          ? 10
          : 0;
  const windowScore = Math.round(
    clamp(
      100 -
        (pm25 / 80) * 55 -
        invWindowPenalty -
        dampOrColdPenalty -
        (gusts >= 50 ? 20 : 0),
      0,
      100
    )
  );
  const windowCard: HealthOutlookCard = {
    key: "window_airing",
    label: "Window Airing",
    category: "home",
    tier: suitabilityTierForScore(windowScore),
    score: windowScore,
    reason:
      windowScore < 50
        ? `Keep windows sealed (PM2.5 ${Math.round(pm25)} ug/m3, ${input.inversionRisk} inversion).`
        : `Clean-air exchange favorable (PM2.5 ${Math.round(pm25)} ug/m3, dew point ${roundTo(td, 1)} C).`,
    available: true,
  };

  // 8. Pollen Card
  const pollenCard = computePollenOutlookCard(input.lat, input.lon, input.pollen);

  return [
    asthmaCard,
    sinusCard,
    dustCard,
    runCard,
    cycleCard,
    drivingCard,
    windowCard,
    pollenCard,
  ];
}
