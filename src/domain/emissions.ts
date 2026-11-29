import type {
  AirQualityReport,
  DirectImpactBreakdown,
  GeneratedSmogPlan,
  HouseholdMember,
  HouseholdProfileInput,
  IaqHack,
  MemberSensitivity,
  RoutineStep,
  SustainableAlternative,
} from "@/types/contracts";
import { getStandardFormalLabel } from "@/utils/format";
import { clamp, roundNonNegative } from "@/utils/math";
import { computeWhoExceedance, selectBestVentilationWindow } from "./aqi";
import {
  CIGARETTE_EQUIVALENT_CAVEAT,
  INDOOR_SOURCE_PM25_UG_M3,
  MASK_FILTRATION_EFFICIENCY,
} from "./constants";
import {
  computeCigaretteEquivalent,
  computeCommuteWeeklySavings,
  computeIndoorCombustionWeeklySavings,
  computeStoveWeeklySavings,
  simulateHouseholdImpact,
} from "./exposure";
import { stripControlChars } from "./text-sanitize";

export interface DeterministicBaselinePlanInput {
  profile: HouseholdProfileInput;
  airQuality: AirQualityReport;
}

export interface DeterministicBaselinePlan {
  summary: string;
  alertLevel: GeneratedSmogPlan["alertLevel"];
  routineSteps: RoutineStep[];
  iaqHacks: IaqHack[];
  sustainableAlternatives: SustainableAlternative[];
  directImpact: DirectImpactBreakdown;
}

export interface DeterministicQuestionInput {
  profile: HouseholdProfileInput;
  airQuality: AirQualityReport;
  question: string;
}

export interface DeterministicQuestionResult {
  answer: string;
  citedMetricDigest: string;
  suggestedFollowUps: string[];
}

function buildRecommendedSimulation(
  profile: HouseholdProfileInput,
  ambientPm25: number,
  options: { enableHepa: boolean; enableCorsi: boolean }
) {
  return simulateHouseholdImpact({
    profile,
    ambientPm25,
    maskType: "n95_kn95",
    enableHepaPurifier: options.enableHepa,
    enableCorsiRosenthal: options.enableCorsi,
    sealWindowsDuringPeak: true,
    useExhaustHoodWhenCooking: true,
    eliminateIncenseAndCandles: true,
    shiftCommuteToTransitOrEv:
      profile.commuteMode === "car_petrol_diesel" || profile.commuteMode === "two_wheeler",
    switchToInductionCooking: profile.stoveType === "biomass_solid_fuel",
    commuteDaysPerWeek: 5,
  });
}

function uniqueSensitivities(members: ReadonlyArray<HouseholdMember>): MemberSensitivity[] {
  const seen = new Set<MemberSensitivity>();
  for (const m of members) {
    seen.add(m.sensitivity);
  }
  return seen.size > 0 ? Array.from(seen) : ["general"];
}

function sensitiveMemberNames(members: ReadonlyArray<HouseholdMember>): string[] {
  return members
    .filter((m) => m.sensitivity !== "general")
    .map(
      (m) =>
        `${stripControlChars(m.name).normalize("NFKC")} (${m.sensitivity.replace("_", "/")})`
    );
}

function determineAlertLevel(
  airQuality: AirQualityReport,
  hasSensitiveMembers: boolean,
): GeneratedSmogPlan["alertLevel"] {
  if (
    airQuality.usEpaAqi >= 201 ||
    airQuality.indiaCpcbAqi >= 301 ||
    airQuality.inversionRisk === "severe"
  ) {
    return "emergency";
  }
  if (
    airQuality.usEpaAqi >= 151 ||
    airQuality.indiaCpcbAqi >= 201 ||
    airQuality.inversionRisk === "high"
  ) {
    return "high";
  }
  if (
    airQuality.usEpaAqi >= 101 ||
    airQuality.indiaCpcbAqi >= 101 ||
    (airQuality.usEpaAqi >= 51 && hasSensitiveMembers) ||
    airQuality.inversionRisk === "moderate"
  ) {
    return "elevated";
  }
  return "normal";
}

function extractWindowShortRange(bestVentilationWindow: string): string {
  const match = /\d{2}:\d{2}[–-]\d{2}:\d{2}/.exec(bestVentilationWindow);
  return match ? match[0] : "13:00–16:00";
}

/**
 * Generates a scientifically grounded, household-personalized deterministic smog action plan
 * tailored to city telemetry, inversion risk, member sensitivities, indoor sources, and commute.
 */
export function buildDeterministicBaselinePlan(
  input: DeterministicBaselinePlanInput,
): DeterministicBaselinePlan {
  const { profile, airQuality } = input;
  const pm25 = airQuality.pollutants.pm25;
  const who = computeWhoExceedance(airQuality.pollutants);
  const windowSelection = selectBestVentilationWindow(airQuality.hourlyForecast);
  const allSensitivities = uniqueSensitivities(profile.members);
  const vulnerableNames = sensitiveMemberNames(profile.members);
  const hasSensitive = vulnerableNames.length > 0;
  const alertLevel = determineAlertLevel(airQuality, hasSensitive);
  const standardLabel = getStandardFormalLabel(airQuality.standard);
  const ventRange = extractWindowShortRange(airQuality.bestVentilationWindow);
  const highSmog = pm25 > 35.4 || airQuality.inversionRisk === "high" || airQuality.inversionRisk === "severe";

  const vulnerableGroups = allSensitivities.filter((s) => s !== "general");
  const targetAllOrSensitive: MemberSensitivity[] =
    vulnerableGroups.length > 0 ? vulnerableGroups : ["general"];

  const filtrationLabel =
    profile.hasHepaPurifier && profile.hasCorsiRosenthal
      ? "HEPA purifier and DIY Corsi-Rosenthal box"
      : profile.hasHepaPurifier
        ? "HEPA purifier"
        : profile.hasCorsiRosenthal
          ? "DIY Corsi-Rosenthal MERV-13 filter"
          : "indoor filtration (HEPA or Corsi-Rosenthal MERV-13)";

  const summaryParts: string[] = [
    `${airQuality.city} is at ${standardLabel} ${airQuality.aqi} (${airQuality.category}) with PM2.5 at ${Math.round(pm25)} ug/m3 (${who.pm25Ratio24h.toFixed(1)}x WHO 2021 24-hr limit) and ${airQuality.inversionRisk} inversion trapping.`,
    vulnerableNames.length > 0
      ? `Priority protection is configured for ${vulnerableNames.join(", ")}.`
      : `Plan is calibrated for your ${profile.homeType.replace("_", " ")} (${profile.members.length} household member${profile.members.length === 1 ? "" : "s"}).`,
    windowSelection.shouldOpenWindows
      ? `Ventilate briefly only during ${ventRange}, and keep peak-hour air sealed.`
      : `Keep exterior windows sealed through peak hours (cleanest dip around ${ventRange}) and run ${filtrationLabel}.`,
  ];

  // Routine Steps (tailored to morning inversion, commute, midday window, cooking, evening combustion, sleep)
  const routineSteps: RoutineStep[] = [];

  // 1. Morning inversion step
  const morningFocus = profile.members.some((m) => m.sensitivity === "infant_child")
    ? "Delay early-morning outdoor play or school bus waiting in open exhaust lanes; "
    : profile.members.some((m) => m.sensitivity === "elderly" || m.sensitivity === "asthma_copd")
      ? "Move morning walks indoors and keep asthma rescue inhalers accessible; "
      : "";
  routineSteps.push({
    id: "morning-inversion-shield",
    timeWindow: "06:00–10:00",
    title: `Morning Inversion Lock-In (${airQuality.city})`,
    action: `${morningFocus}Keep windows closed during morning traffic buildup (${airQuality.inversionRisk} inversion risk). ${profile.hasHepaPurifier || profile.hasCorsiRosenthal ? `Run your ${filtrationLabel} on medium-high in primary living rooms.` : "Use wet-mopping instead of dry sweeping and block door under-gaps with rolled damp towels."}`,
    rationale: airQuality.inversionReason,
    targetGroups: targetAllOrSensitive,
    priority: alertLevel === "emergency" || alertLevel === "high" ? "critical" : "high",
    estimatedPm25ReductionPct: profile.hasHepaPurifier || profile.hasCorsiRosenthal ? 65 : 40,
  });

  // 2. Commute step tailored to commuteMode
  const commuteLabels: Record<HouseholdProfileInput["commuteMode"], string> = {
    car_petrol_diesel: "petrol/diesel car",
    two_wheeler: "two-wheeler",
    car_ev: "electric vehicle",
    public_transit: "public transit",
    walk_cycle: "walking/cycling",
    work_from_home: "home workspace",
  };
  const commuteAction =
    profile.commuteMode === "work_from_home"
      ? `Since your primary commute is work-from-home, keep interior doors shut near street-facing windows and avoid midday errand trips during high-NO2 traffic peaks.`
      : profile.commuteMode === "two_wheeler" || profile.commuteMode === "walk_cycle"
        ? `Your ${profile.commuteKmDaily} km/day ${commuteLabels[profile.commuteMode]} commute has direct unshielded roadway PM2.5 exposure; wear a snug N95/KN95 (95% filtration vs 40% for surgical masks) or shift peak-smog days to metro/bus.`
        : profile.commuteMode === "car_petrol_diesel"
          ? `For your ${profile.commuteKmDaily} km/day ${commuteLabels[profile.commuteMode]} commute, switch cabin HVAC to recirculation mode on congested corridors and bundle errands or take public transit on high-smog days.`
          : `During your ${profile.commuteKmDaily} km/day ${commuteLabels[profile.commuteMode]} commute, wear an N95/KN95 on station platforms or roadside segments when PM2.5 exceeds 35 ug/m3.`;

  routineSteps.push({
    id: "commute-exposure-guard",
    timeWindow: "08:00–10:30 & 17:30–20:00",
    title: "Commute & Roadside Exposure Control",
    action: commuteAction,
    rationale: `Roadside NO2 and fine particulates spike 2–4x above urban background during rush-hour inversions; N95/KN95 cuts inhaled PM2.5 by ${Math.round(MASK_FILTRATION_EFFICIENCY.n95_kn95 * 100)}%.`,
    targetGroups: allSensitivities.includes("outdoor_worker")
      ? ["outdoor_worker", ...targetAllOrSensitive.filter((g) => g !== "outdoor_worker")]
      : allSensitivities,
    priority: highSmog ? "critical" : "high",
    estimatedPm25ReductionPct:
      profile.commuteMode === "work_from_home" ? 30 : 85,
  });

  // 3. Midday ventilation step tailored to bestVentilationWindow and ventilationType
  routineSteps.push({
    id: "midday-ventilation-window",
    timeWindow: ventRange,
    title: windowSelection.shouldOpenWindows
      ? "Clean-Air Cross-Ventilation Window"
      : "Sealed-Envelope Filtration Dip Window",
    action: windowSelection.shouldOpenWindows
      ? `Open cross-ventilation paths for 20–30 minutes during ${ventRange} (${airQuality.bestVentilationWindow}), then close before late-afternoon cooling traps pollutants again.`
      : `Do not leave windows open for long stretches even during ${ventRange} (${airQuality.bestVentilationWindow}). Limit outside air intake to a brief 10-minute purge only if indoor CO2/cooking odor rises, while running ${filtrationLabel}.`,
    rationale: windowSelection.reason,
    targetGroups: allSensitivities,
    priority: "high",
    estimatedPm25ReductionPct: windowSelection.shouldOpenWindows ? 35 : 55,
  });

  // 4. Cooking & indoor combustion step tailored to stoveType, hasExhaustHood, usesIncense, usesCandles
  const combustionTriggers: string[] = [];
  if (profile.stoveType === "biomass_solid_fuel") {
    combustionTriggers.push("biomass/solid-fuel cooking (+90 ug/m3 indoor PM2.5 spike)");
  } else if (profile.stoveType !== "induction_electric") {
    combustionTriggers.push(
      `${profile.stoveType.replace(/_/g, " ")} cooking (${profile.hasExhaustHood ? "with exhaust hood" : "without exhaust hood, +35 ug/m3 PM2.5"})`,
    );
  }
  if (profile.usesIncense) {
    combustionTriggers.push(`incense burning (+${INDOOR_SOURCE_PM25_UG_M3.incense} ug/m3 PM2.5)`);
  }
  if (profile.usesCandles) {
    combustionTriggers.push(`candles (+${INDOOR_SOURCE_PM25_UG_M3.candles} ug/m3 PM2.5)`);
  }

  routineSteps.push({
    id: "kitchen-and-combustion-protocol",
    timeWindow: "12:00–13:30 & 19:00–21:00",
    title: "Zero-Spike Cooking & Indoor Source Protocol",
    action:
      combustionTriggers.length > 0
        ? `Address active indoor sources (${combustionTriggers.join("; ")}): ${profile.hasExhaustHood ? "run your kitchen exhaust hood 5 minutes before through 15 minutes after cooking" : "cook with tightly fitted lids, use an electric kettle/induction hotplate for boiling, and briefly crack only the kitchen window while closing interior bedroom doors"}. ${profile.usesIncense || profile.usesCandles ? "Pause incense and candles completely during high-AQI days." : ""}`.trim()
        : `Maintain your clean electric/induction cooking setup with lids on pots to minimize cooking oil aerosol and keep indoor PM2.5 below ambient levels.`,
    rationale: `Eliminating unvented indoor combustion prevents +12 to +90 ug/m3 acute PM2.5 and NO2 spikes trapped inside sealed winter homes.`,
    targetGroups: targetAllOrSensitive,
    priority: profile.stoveType === "biomass_solid_fuel" || profile.usesIncense || !profile.hasExhaustHood ? "critical" : "recommended",
    estimatedPm25ReductionPct: profile.usesIncense || !profile.hasExhaustHood ? 50 : 20,
  });

  // 5. Overnight sleep clean-zone step
  routineSteps.push({
    id: "overnight-bedroom-clean-zone",
    timeWindow: "22:00–06:00",
    title: "Overnight Clean-Air Sleep Zone",
    action: `Keep bedroom doors and windows shut overnight while nocturnal boundary layer height drops. ${profile.hasHepaPurifier || profile.hasCorsiRosenthal ? `Place your ${filtrationLabel} near sleeping areas on low/quiet continuous mode.` : "Consolidate sleeping areas where a low-cost MERV-13 box-fan purifier can maintain an overnight clean-air zone."}`,
    rationale: `Household members spend ~8 hours sleeping; keeping bedroom PM2.5 low cuts daily inhaled dose substantially for ${vulnerableNames.length > 0 ? vulnerableNames.join(" and ") : "every member"}.`,
    targetGroups: targetAllOrSensitive,
    priority: "high",
    estimatedPm25ReductionPct: 70,
  });

  // IAQ Hacks (strictly matching HouseholdProfile traits)
  const iaqHacks: IaqHack[] = [];

  if (!profile.hasCorsiRosenthal) {
    iaqHacks.push({
      id: "diy-corsi-rosenthal-box",
      title: "Build a 4-Filter Corsi-Rosenthal MERV-13 Box Fan Purifier",
      category: "filtration",
      costTier: "low_cost_diy",
      estimatedCostUsd: 65,
      effectivenessPct: 80,
      steps: [
        "Tape four 20x20-inch MERV-13 HVAC filters into a hollow square with airflow arrows pointing inward.",
        "Seal a cardboard base plate to the bottom and mount a 20-inch UL-listed box fan on top blowing upward.",
        "Run on medium speed in the main living room or bedroom during inversion hours.",
      ],
      safetyNote:
        "Use a modern UL/CE-listed box fan with thermal fuse protection; never cover the motor housing or run with damaged cords.",
    });
  }

  if (!profile.hasHepaPurifier) {
    iaqHacks.push({
      id: "bedroom-hepa-clean-room",
      title: "Dedicated True-HEPA Bedroom Clean Room",
      category: "filtration",
      costTier: "moderate",
      estimatedCostUsd: 140,
      effectivenessPct: 85,
      steps: [
        "Select a mechanical True-HEPA (H13) purifier sized to deliver >= 4.8 air changes per hour for your bedroom.",
        "Place 30 cm away from walls and run continuously through the night.",
      ],
      safetyNote:
        "Disable any optional ionizer, UV-C, or plasma mode so the unit emits zero indoor ozone.",
    });
  }

  if (
    profile.ventilationType === "natural_windows" ||
    profile.ventilationType === "cross_ventilation" ||
    profile.ventilationType === "mixed"
  ) {
    iaqHacks.push({
      id: "door-window-draft-sealing",
      title: "Weatherstrip Window Gaps & Door Sweeps for Peak Smog",
      category: "sealing",
      costTier: "low_cost_diy",
      estimatedCostUsd: 12,
      effectivenessPct: 45,
      steps: [
        "Apply foam weatherstripping tape along loose window sashes facing roadways.",
        "Place a weighted fabric draft stopper or door sweep under the main entry door.",
      ],
      safetyNote:
        "Never seal a room airtight while burning gas, kerosene, or solid fuel inside due to carbon monoxide buildup.",
    });
  }

  if (!profile.hasExhaustHood && profile.stoveType !== "induction_electric") {
    iaqHacks.push({
      id: "kitchen-containment-venting",
      title: "Cross-Draft Kitchen Containment & Lid-First Cooking",
      category: "cooking",
      costTier: "free",
      estimatedCostUsd: 0,
      effectivenessPct: 50,
      steps: [
        "Close the kitchen-to-living-room door while cooking and keep pot lids on.",
        "Position a small fan pointing outward at the kitchen window (never inward) during frying or high-heat cooking.",
      ],
      safetyNote:
        "Ensure slight make-up air flows so open flame burners always receive adequate oxygen for complete combustion.",
    });
  }

  if (profile.usesIncense || profile.usesCandles) {
    iaqHacks.push({
      id: "combustion-free-rituals",
      title: "Smokeless LED Diya / Electric Diffuser Swap",
      category: "combustion_free",
      costTier: "free",
      estimatedCostUsd: 0,
      effectivenessPct: 40,
      steps: [
        `Replace ${profile.usesIncense && profile.usesCandles ? "incense sticks and candles" : profile.usesIncense ? "incense sticks" : "candles"} with rechargeable LED diyas/candles on high-AQI days.`,
        "If scent is desired, use dried citrus peel or simmer whole spices briefly in covered water instead of smoke combustion.",
      ],
      safetyNote:
        "Avoid chemical aerosol air fresheners and synthetic plug-ins, which add volatile organic compounds (VOCs) indoor.",
    });
  }

  // Always include timed purge ventilation hack so every profile has actionable zero-cost IAQ guidance
  iaqHacks.push({
    id: "timed-clean-window-purge",
    title: "Synchronized Midday Fresh-Air Purge",
    category: "ventilation",
    costTier: "free",
    estimatedCostUsd: 0,
    effectivenessPct: 35,
    steps: [
      `Set a phone reminder for ${ventRange} (${airQuality.bestVentilationWindow}).`,
      windowSelection.shouldOpenWindows
        ? "Open opposite windows for 20–30 minutes to flush indoor CO2/VOCs, then reseal."
        : "During severe smog, keep windows sealed and pause purge unless CO2/cooking smoke accumulates; rely on filtration.",
    ],
    safetyNote:
      "If anyone in the home notices shortness of breath or wheezing during ventilation, close windows immediately and run filtration.",
  });

  // Sustainable Alternatives (computed using DEFRA/EPA factors)
  const sustainableAlternatives: SustainableAlternative[] = [];

  if (
    (profile.commuteMode === "car_petrol_diesel" || profile.commuteMode === "two_wheeler") &&
    profile.commuteKmDaily > 0
  ) {
    const commuteSavings = computeCommuteWeeklySavings(
      profile.commuteMode,
      profile.commuteKmDaily,
      5
    );
    sustainableAlternatives.push({
      id: "shift-commute-transit",
      domain: "commute",
      currentHabit: `${profile.commuteKmDaily} km/day by ${commuteLabels[profile.commuteMode]} (5 days/week)`,
      recommendedSwap: "Shift 3–5 commute days/week to metro, bus, or pooled EV transit",
      co2eSavedKgPerWeek: commuteSavings.co2eKg,
      pm25SavedMgPerWeek: commuteSavings.pm25Mg,
      noxSavedMgPerWeek: commuteSavings.noxMg,
      feasibility: "immediate",
    });
  } else {
    sustainableAlternatives.push({
      id: "maintain-low-emission-commute",
      domain: "commute",
      currentHabit: `${profile.commuteKmDaily} km/day via ${commuteLabels[profile.commuteMode]}`,
      recommendedSwap: "Keep low-tailpipe commuting and pair with zero-idling errands",
      co2eSavedKgPerWeek: 3.4,
      pm25SavedMgPerWeek: 240,
      noxSavedMgPerWeek: 4400,
      feasibility: "immediate",
    });
  }

  if (profile.stoveType !== "induction_electric") {
    const stoveSavings = computeStoveWeeklySavings(profile.stoveType);
    sustainableAlternatives.push({
      id: "adopt-induction-cooking",
      domain: "cooking",
      currentHabit: `Primary cooking on ${profile.stoveType.replace(/_/g, " ")}`,
      recommendedSwap:
        profile.stoveType === "biomass_solid_fuel"
          ? "Urgent shift to induction + clean LPG/PNG backup with outdoor venting"
          : "Adopt a portable single-burner induction cooktop for daily boiling, tea, and sautéing",
      co2eSavedKgPerWeek: stoveSavings.co2eKg,
      pm25SavedMgPerWeek: stoveSavings.pm25Mg,
      noxSavedMgPerWeek: stoveSavings.noxMg,
      feasibility: profile.stoveType === "biomass_solid_fuel" ? "immediate" : "short_term",
    });
  } else {
    sustainableAlternatives.push({
      id: "clean-cooking-efficiency",
      domain: "energy",
      currentHabit: "Induction electric cooking",
      recommendedSwap: "Use pressure cookers and residual heat to cut peak-grid fossil load",
      co2eSavedKgPerWeek: 0.9,
      pm25SavedMgPerWeek: 15,
      noxSavedMgPerWeek: 75,
      feasibility: "immediate",
    });
  }

  if (profile.usesIncense || profile.usesCandles) {
    const indoorSavings = computeIndoorCombustionWeeklySavings(
      profile.usesIncense,
      profile.usesCandles
    );

    sustainableAlternatives.push({
      id: "eliminate-indoor-smoke",
      domain: "indoor_habits",
      currentHabit: `Regular ${profile.usesIncense && profile.usesCandles ? "incense and candle" : profile.usesIncense ? "incense" : "candle"} burning`,
      recommendedSwap: "Switch to smokeless LED/electric alternatives during winter inversion months",
      co2eSavedKgPerWeek: indoorSavings.co2eKg,
      pm25SavedMgPerWeek: indoorSavings.pm25Mg,
      noxSavedMgPerWeek: indoorSavings.noxMg,
      feasibility: "immediate",
    });
  }

  // Always add neighborhood/RWA collective clean-air advocacy option
  sustainableAlternatives.push({
    id: "rwa-anti-idling-clean-air-pledge",
    domain: "advocacy",
    currentHabit: "Unregulated neighborhood idling, leaf/waste burning, and diesel backup runs",
    recommendedSwap:
      "Share VayuGuard RWA bulletin: zero leaf-burning, 2-minute school/gate engine-off rule, and shared DIY Corsi-Rosenthal workshop",
    co2eSavedKgPerWeek: 4.5,
    pm25SavedMgPerWeek: 1200,
    noxSavedMgPerWeek: 2800,
    feasibility: "immediate",
  });

  // Direct impact via simulator using recommended household mitigations
  const simResult = buildRecommendedSimulation(profile, pm25, {
    enableHepa: profile.hasHepaPurifier || alertLevel === "emergency" || alertLevel === "high",
    enableCorsi: !profile.hasHepaPurifier,
  });

  return {
    summary: summaryParts.join(" "),
    alertLevel,
    routineSteps,
    iaqHacks,
    sustainableAlternatives,
    directImpact: simResult.impact,
  };
}

/**
 * Answers household air-quality questions deterministically using live air quality telemetry
 * and the active household profile.
 */
export function answerQuestionDeterministically(
  input: DeterministicQuestionInput,
): DeterministicQuestionResult {
  const { profile, airQuality, question } = input;
  const q = question.toLowerCase();
  const pm25 = Math.round(airQuality.pollutants.pm25);
  const who = computeWhoExceedance(airQuality.pollutants);
  const windowSelection = selectBestVentilationWindow(airQuality.hourlyForecast);
  const standardLabel = airQuality.standard === "INDIA_CPCB" ? "India CPCB" : "US EPA";
  const vulnerable = sensitiveMemberNames(profile.members);

  const citedMetricDigest = `${airQuality.city}: ${standardLabel} AQI ${airQuality.aqi} (${airQuality.category}) | PM2.5 ${pm25} ug/m3 (${who.pm25Ratio24h.toFixed(1)}x WHO 24h) | Inversion: ${airQuality.inversionRisk} | Window: ${airQuality.bestVentilationWindow}`;

  const simResult = buildRecommendedSimulation(profile, airQuality.pollutants.pm25, {
    enableHepa: !profile.hasHepaPurifier && !profile.hasCorsiRosenthal,
    enableCorsi: false,
  });

  let answer: string;
  let suggestedFollowUps: string[];

  if (/(window|ventilat|open|air out|fresh air|purge)/.test(q)) {
    answer = windowSelection.shouldOpenWindows
      ? `In ${airQuality.city}, ${airQuality.bestVentilationWindow} is your cleanest natural-ventilation slot (~${windowSelection.avgPm25} ug/m3 PM2.5, AQI ${windowSelection.avgAqi}). Open windows for 20–30 minutes then, and keep them closed during ${airQuality.inversionRisk}-risk morning/evening hours (${airQuality.inversionReason}).`
      : `Keep windows sealed in ${airQuality.city} right now: PM2.5 is ${pm25} ug/m3 (${who.pm25Ratio24h.toFixed(1)}x WHO 24h limit) with ${airQuality.inversionRisk} inversion trapping (${airQuality.inversionReason}). Even during the ${airQuality.bestVentilationWindow} dip, outdoor air stays elevated—rely on ${profile.hasHepaPurifier || profile.hasCorsiRosenthal ? "your indoor purifier" : "a HEPA or DIY Corsi-Rosenthal MERV-13 filter"} instead.`;
    suggestedFollowUps = [
      "How much does sealing windows and adding a Corsi-Rosenthal box cut our indoor PM2.5?",
      "Is it safe to cook with our current stove when windows are sealed?",
      "What mask should we wear for today's commute?",
    ];
  } else if (/(mask|n95|kn95|surgical|commute|walk|run|jog|exercise|outdoor|school)/.test(q)) {
    const memberCaution =
      vulnerable.length > 0
        ? ` Because your household includes ${vulnerable.join(", ")}, move vigorous outdoor exercise indoors while PM2.5 is ${pm25} ug/m3.`
        : "";
    answer = `At ${standardLabel} AQI ${airQuality.aqi} (${airQuality.category}, PM2.5 ${pm25} ug/m3) in ${airQuality.city}, an N95/KN95 respirator blocks ~95% of fine particulates versus only ~40% for a loose surgical mask.${memberCaution} For your ${profile.commuteKmDaily} km/day ${profile.commuteMode.replace(/_/g, " ")} commute, shifting to public transit/EV or sealing cabin recirculation avoids direct exhaust plumes during peak ${airQuality.inversionRisk} inversion hours.`;
    suggestedFollowUps = [
      "When is the safest hour window to open windows today?",
      "How many cigarette-equivalents of exposure do these actions save our family?",
      "What indoor air quality hacks work best for our home?",
    ];
  } else if (/(cook|stove|lpg|png|gas|induction|hood|incense|candle|diya|indoor|hepa|corsi|purifier|filter)/.test(q)) {
    const sources: string[] = [];
    if (profile.stoveType !== "induction_electric" && !profile.hasExhaustHood) {
      sources.push("unvented stove cooking (+35 to +90 ug/m3)");
    }
    if (profile.usesIncense) {
      sources.push(`incense (+${INDOOR_SOURCE_PM25_UG_M3.incense} ug/m3)`);
    }
    if (profile.usesCandles) {
      sources.push(`candles (+${INDOOR_SOURCE_PM25_UG_M3.candles} ug/m3)`);
    }
    const sourceLine =
      sources.length > 0
        ? `Your profile currently includes indoor PM2.5 sources: ${sources.join(", ")}.`
        : "Your profile avoids major indoor combustion spikes.";
    answer = `${sourceLine} In ${airQuality.city} (outdoor PM2.5 ${pm25} ug/m3), sealing peak windows, eliminating indoor smoke, and running filtration drops estimated indoor PM2.5 from ${simResult.indoorPm25BaselineUgM3} ug/m3 to ${simResult.indoorPm25MitigatedUgM3} ug/m3 (${simResult.indoorReductionPct}% reduction), saving ${simResult.impact.pm25DoseSavedUg} ug of family inhaled PM2.5 daily.`;
    suggestedFollowUps = [
      "How do we build a $65 DIY Corsi-Rosenthal MERV-13 purifier safely?",
      "How much CO2e and NOx would switching to induction cooking save per week?",
      "When should we briefly ventilate after cooking?",
    ];
  } else if (/(cigarette|cigar|smoke|who|risk|asthma|child|infant|elder|senior|pregnant|health)/.test(q)) {
    const dailyCigs = computeCigaretteEquivalent(airQuality.pollutants.pm25);
    answer = `In ${airQuality.city}, outdoor PM2.5 of ${pm25} ug/m3 is ${who.pm25Ratio24h.toFixed(1)}x the WHO 2021 24-hour guideline (15 ug/m3), corresponding to roughly ${dailyCigs} cigarette-equivalents/day under continuous ambient exposure. Caveat: ${CIGARETTE_EQUIVALENT_CAVEAT} With indoor sealing, source control, filtration, and N95 masking outdoors, your household reduces daily inhaled dose by ${simResult.impact.pm25DoseSavedUg} ug (~${simResult.impact.cigaretteEquivalentReduced} cigarette-equivalents/day avoided).${vulnerable.length > 0 ? ` Prioritize bedroom clean-air zones for ${vulnerable.join(", ")}.` : ""}`;
    suggestedFollowUps = [
      "What daily routine should our sensitive family members follow today?",
      "What indoor air quality hacks give the highest protection per dollar?",
      "If 100 neighbors do this, what is our collective impact?",
    ];
  } else if (/(inversion|winter|trap|wind|why|smog|forecast|community|100|rwa|co2)/.test(q)) {
    answer = `${airQuality.city} currently shows ${airQuality.inversionRisk.toUpperCase()} inversion risk: ${airQuality.inversionReason} Dominant pollutant is ${airQuality.dominantPollutant.toUpperCase()} at ${standardLabel} AQI ${airQuality.aqi}. Collective household shifts (cleaner commute, induction/hood venting, zero incense) save ${simResult.impact.co2eSavedKg} kg CO2e/week per home — scaling to ${simResult.impact.community100HomesCo2eKg} kg CO2e and ${simResult.impact.community100HomesPm25SavedG} g PM2.5 prevented every week across 100 neighboring homes.`;
    suggestedFollowUps = [
      "When is the best ventilation window in the next 24 hours?",
      "How should we protect children or seniors during evening peaks?",
      "Can you break down our indoor vs outdoor PM2.5 exposure?",
    ];
  } else {
    answer = `In ${airQuality.city}, air quality is ${airQuality.category} (${standardLabel} AQI ${airQuality.aqi}, PM2.5 ${pm25} ug/m3 — ${who.pm25Ratio24h.toFixed(1)}x WHO 2021 24-hr limit) with ${airQuality.inversionRisk} inversion trapping. ${airQuality.bestVentilationWindow}. Combining peak window sealing, source control, and N95 masking outdoors cuts your household's indoor PM2.5 from ${simResult.indoorPm25BaselineUgM3} to ${simResult.indoorPm25MitigatedUgM3} ug/m3 (${simResult.indoorReductionPct}% drop) and avoids ${simResult.impact.pm25DoseSavedUg} ug of inhaled PM2.5 daily.`;
    suggestedFollowUps = [
      "Should we open windows today or keep them sealed?",
      "What mask and commute changes help most right now?",
      "How much does our stove or incense affect indoor PM2.5?",
    ];
  }

  return {
    answer,
    citedMetricDigest,
    suggestedFollowUps,
  };
}

const IAQ_CATEGORY_EFFECTIVENESS_CAPS: Readonly<Record<IaqHack["category"], number>> = {
  filtration: 90,
  cooking: 75,
  combustion_free: 85,
  sealing: 60,
  ventilation: 60,
};

/**
 * Anchors LLM-generated plan numeric percentages and weekly emission savings to deterministic
 * `src/domain` scientific bounds so hallucinated LLM numbers cannot skew saved plans or action logs.
 */
export function anchorPlanNumericsToDomain<
  T extends {
    routineSteps: RoutineStep[];
    iaqHacks: IaqHack[];
    sustainableAlternatives: SustainableAlternative[];
  },
>(
  payload: T,
  baseline: Pick<
    DeterministicBaselinePlan,
    "routineSteps" | "iaqHacks" | "sustainableAlternatives"
  >,
  profile: HouseholdProfileInput
): T {
  const baselineStepsById = new Map(baseline.routineSteps.map((s) => [s.id, s]));
  const baselineHacksById = new Map(baseline.iaqHacks.map((h) => [h.id, h]));
  const baselineAltsById = new Map(
    baseline.sustainableAlternatives.map((a) => [a.id, a])
  );
  const baselineAltsByDomain = new Map(
    baseline.sustainableAlternatives.map((a) => [a.domain, a])
  );

  const routineSteps = payload.routineSteps.map((step, idx) => {
    const base = baselineStepsById.get(step.id) ?? baseline.routineSteps[idx];
    const minPct = base ? Math.max(5, base.estimatedPm25ReductionPct - 15) : 5;
    const maxPct = base ? Math.min(95, base.estimatedPm25ReductionPct + 15) : 95;
    return {
      ...step,
      estimatedPm25ReductionPct: Math.round(
        clamp(step.estimatedPm25ReductionPct, minPct, maxPct)
      ),
    };
  });

  const iaqHacks = payload.iaqHacks.map((hack) => {
    const catCap = IAQ_CATEGORY_EFFECTIVENESS_CAPS[hack.category];
    const base = baselineHacksById.get(hack.id);
    const minEff = base ? Math.max(5, base.effectivenessPct - 15) : 5;
    const maxEff = base ? Math.min(catCap, base.effectivenessPct + 15) : catCap;
    const maxCost = base ? Math.max(250, base.estimatedCostUsd * 2) : 500;
    return {
      ...hack,
      effectivenessPct: Math.round(clamp(hack.effectivenessPct, minEff, maxEff)),
      estimatedCostUsd: Math.round(clamp(hack.estimatedCostUsd, 0, maxCost)),
    };
  });

  const commuteCap = computeCommuteWeeklySavings(
    profile.commuteMode,
    profile.commuteKmDaily,
    7
  );
  const stoveCap = computeStoveWeeklySavings(profile.stoveType);
  const indoorCap = computeIndoorCombustionWeeklySavings(
    profile.usesIncense,
    profile.usesCandles
  );

  const sustainableAlternatives = payload.sustainableAlternatives.map((alt) => {
    const base =
      baselineAltsById.get(alt.id) ?? baselineAltsByDomain.get(alt.domain);

    let maxCo2e = 10;
    let maxPm25 = 2000;
    let maxNox = 5000;

    if (alt.domain === "commute") {
      maxCo2e = Math.max(5, commuteCap.co2eKg, (base?.co2eSavedKgPerWeek ?? 0) * 1.25);
      maxPm25 = Math.max(500, commuteCap.pm25Mg, (base?.pm25SavedMgPerWeek ?? 0) * 1.25);
      maxNox = Math.max(5000, commuteCap.noxMg, (base?.noxSavedMgPerWeek ?? 0) * 1.25);
    } else if (alt.domain === "cooking") {
      maxCo2e = Math.max(2, stoveCap.co2eKg, (base?.co2eSavedKgPerWeek ?? 0) * 1.25);
      maxPm25 = Math.max(50, stoveCap.pm25Mg, (base?.pm25SavedMgPerWeek ?? 0) * 1.25);
      maxNox = Math.max(250, stoveCap.noxMg, (base?.noxSavedMgPerWeek ?? 0) * 1.25);
    } else if (alt.domain === "indoor_habits") {
      maxCo2e = Math.max(1, indoorCap.co2eKg, (base?.co2eSavedKgPerWeek ?? 0) * 1.25);
      maxPm25 = Math.max(250, indoorCap.pm25Mg, (base?.pm25SavedMgPerWeek ?? 0) * 1.25);
      maxNox = Math.max(150, indoorCap.noxMg, (base?.noxSavedMgPerWeek ?? 0) * 1.25);
    } else if (alt.domain === "energy") {
      maxCo2e = Math.max(10, (base?.co2eSavedKgPerWeek ?? 0) * 1.5);
      maxPm25 = Math.max(500, (base?.pm25SavedMgPerWeek ?? 0) * 1.5);
      maxNox = Math.max(1500, (base?.noxSavedMgPerWeek ?? 0) * 1.5);
    } else {
      maxCo2e = Math.max(10, (base?.co2eSavedKgPerWeek ?? 0) * 1.5);
      maxPm25 = Math.max(2000, (base?.pm25SavedMgPerWeek ?? 0) * 1.5);
      maxNox = Math.max(5000, (base?.noxSavedMgPerWeek ?? 0) * 1.5);
    }

    return {
      ...alt,
      co2eSavedKgPerWeek: roundNonNegative(
        clamp(alt.co2eSavedKgPerWeek, 0, maxCo2e),
        2
      ),
      pm25SavedMgPerWeek: roundNonNegative(
        clamp(alt.pm25SavedMgPerWeek, 0, maxPm25),
        1
      ),
      noxSavedMgPerWeek: roundNonNegative(
        clamp(alt.noxSavedMgPerWeek, 0, maxNox),
        1
      ),
    };
  });

  return {
    ...payload,
    routineSteps,
    iaqHacks,
    sustainableAlternatives,
  };
}
