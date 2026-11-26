import type {
  CommuteMode,
  MaskType,
  MemberSensitivity,
  PollutantKey,
  StoveType,
  VentilationType,
} from "@/types/contracts";

/**
 * Linear AQI breakpoint segment mapping pollutant concentration [cLow, cHigh]
 * to sub-index range [iLow, iHigh].
 */
export interface AqiBreakpoint {
  readonly cLow: number;
  readonly cHigh: number;
  readonly iLow: number;
  readonly iHigh: number;
  readonly category: string;
}

/**
 * WHO 2021 Global Air Quality Guidelines (all concentrations in ug/m3 unless noted).
 * Note: CO 24-hour guideline is 4 mg/m3 (= 4,000 ug/m3).
 */
export const WHO_2021_AQG = {
  pm25: { guideline24hUgM3: 15, guidelineAnnualUgM3: 5 },
  pm10: { guideline24hUgM3: 45, guidelineAnnualUgM3: 15 },
  no2: { guideline24hUgM3: 25, guidelineAnnualUgM3: 10 },
  so2: { guideline24hUgM3: 40 },
  co: { guideline24hMgM3: 4, guideline24hUgM3: 4000 },
  o3: { guideline8hPeakUgM3: 100, guidelinePeakSeasonUgM3: 60 },
} as const;

/**
 * Molar-volume conversion factors at 25 C and 1 atm (24.45 L/mol)
 * for converting ug/m3 pollutant values into ppb or ppm required by US EPA AQI tables.
 */
export const GAS_CONVERSION_25C = {
  no2UgM3PerPpb: 1.882, // MW 46.0055 / 24.45
  o3UgM3PerPpb: 1.963, // MW 48.00 / 24.45
  so2UgM3PerPpb: 2.62, // MW 64.066 / 24.45
  coUgM3PerPpm: 1145.6, // MW 28.01 / 24.45 * 1000
  coUgM3PerMgM3: 1000,
} as const;

/**
 * US EPA May 2024 AQI breakpoints (40 CFR Part 58 Appendix G, effective May 6, 2024).
 * PM2.5 in ug/m3 (0.1 precision); PM10 in ug/m3 (int); NO2, O3, SO2 in ppb (int); CO in ppm (0.1 precision).
 */
export const US_EPA_AQI_BREAKPOINTS: Readonly<Record<PollutantKey, readonly AqiBreakpoint[]>> = {
  pm25: [
    { cLow: 0.0, cHigh: 9.0, iLow: 0, iHigh: 50, category: "Good" },
    { cLow: 9.1, cHigh: 35.4, iLow: 51, iHigh: 100, category: "Moderate" },
    { cLow: 35.5, cHigh: 55.4, iLow: 101, iHigh: 150, category: "Unhealthy for Sensitive Groups" },
    { cLow: 55.5, cHigh: 125.4, iLow: 151, iHigh: 200, category: "Unhealthy" },
    { cLow: 125.5, cHigh: 225.4, iLow: 201, iHigh: 300, category: "Very Unhealthy" },
    { cLow: 225.5, cHigh: 325.4, iLow: 301, iHigh: 400, category: "Hazardous" },
    { cLow: 325.5, cHigh: 500.4, iLow: 401, iHigh: 500, category: "Hazardous" },
  ],
  pm10: [
    { cLow: 0, cHigh: 54, iLow: 0, iHigh: 50, category: "Good" },
    { cLow: 55, cHigh: 154, iLow: 51, iHigh: 100, category: "Moderate" },
    { cLow: 155, cHigh: 254, iLow: 101, iHigh: 150, category: "Unhealthy for Sensitive Groups" },
    { cLow: 255, cHigh: 354, iLow: 151, iHigh: 200, category: "Unhealthy" },
    { cLow: 355, cHigh: 424, iLow: 201, iHigh: 300, category: "Very Unhealthy" },
    { cLow: 425, cHigh: 504, iLow: 301, iHigh: 400, category: "Hazardous" },
    { cLow: 505, cHigh: 604, iLow: 401, iHigh: 500, category: "Hazardous" },
  ],
  no2: [
    { cLow: 0, cHigh: 53, iLow: 0, iHigh: 50, category: "Good" },
    { cLow: 54, cHigh: 100, iLow: 51, iHigh: 100, category: "Moderate" },
    { cLow: 101, cHigh: 360, iLow: 101, iHigh: 150, category: "Unhealthy for Sensitive Groups" },
    { cLow: 361, cHigh: 649, iLow: 151, iHigh: 200, category: "Unhealthy" },
    { cLow: 650, cHigh: 1249, iLow: 201, iHigh: 300, category: "Very Unhealthy" },
    { cLow: 1250, cHigh: 1649, iLow: 301, iHigh: 400, category: "Hazardous" },
    { cLow: 1650, cHigh: 2049, iLow: 401, iHigh: 500, category: "Hazardous" },
  ],
  o3: [
    { cLow: 0, cHigh: 54, iLow: 0, iHigh: 50, category: "Good" },
    { cLow: 55, cHigh: 70, iLow: 51, iHigh: 100, category: "Moderate" },
    { cLow: 71, cHigh: 85, iLow: 101, iHigh: 150, category: "Unhealthy for Sensitive Groups" },
    { cLow: 86, cHigh: 105, iLow: 151, iHigh: 200, category: "Unhealthy" },
    { cLow: 106, cHigh: 200, iLow: 201, iHigh: 300, category: "Very Unhealthy" },
    { cLow: 201, cHigh: 404, iLow: 301, iHigh: 400, category: "Hazardous" },
    { cLow: 405, cHigh: 604, iLow: 401, iHigh: 500, category: "Hazardous" },
  ],
  so2: [
    { cLow: 0, cHigh: 35, iLow: 0, iHigh: 50, category: "Good" },
    { cLow: 36, cHigh: 75, iLow: 51, iHigh: 100, category: "Moderate" },
    { cLow: 76, cHigh: 185, iLow: 101, iHigh: 150, category: "Unhealthy for Sensitive Groups" },
    { cLow: 186, cHigh: 304, iLow: 151, iHigh: 200, category: "Unhealthy" },
    { cLow: 305, cHigh: 604, iLow: 201, iHigh: 300, category: "Very Unhealthy" },
    { cLow: 605, cHigh: 804, iLow: 301, iHigh: 400, category: "Hazardous" },
    { cLow: 805, cHigh: 1004, iLow: 401, iHigh: 500, category: "Hazardous" },
  ],
  co: [
    { cLow: 0.0, cHigh: 4.4, iLow: 0, iHigh: 50, category: "Good" },
    { cLow: 4.5, cHigh: 9.4, iLow: 51, iHigh: 100, category: "Moderate" },
    { cLow: 9.5, cHigh: 12.4, iLow: 101, iHigh: 150, category: "Unhealthy for Sensitive Groups" },
    { cLow: 12.5, cHigh: 15.4, iLow: 151, iHigh: 200, category: "Unhealthy" },
    { cLow: 15.5, cHigh: 30.4, iLow: 201, iHigh: 300, category: "Very Unhealthy" },
    { cLow: 30.5, cHigh: 40.4, iLow: 301, iHigh: 400, category: "Hazardous" },
    { cLow: 40.5, cHigh: 50.4, iLow: 401, iHigh: 500, category: "Hazardous" },
  ],
};

/**
 * India CPCB National Air Quality Index (NAQI) breakpoints.
 * PM2.5, PM10, NO2, O3, SO2 in ug/m3 (integer); CO in mg/m3 (0.1 precision).
 */
export const INDIA_CPCB_AQI_BREAKPOINTS: Readonly<Record<PollutantKey, readonly AqiBreakpoint[]>> = {
  pm25: [
    { cLow: 0, cHigh: 30, iLow: 0, iHigh: 50, category: "Good" },
    { cLow: 31, cHigh: 60, iLow: 51, iHigh: 100, category: "Satisfactory" },
    { cLow: 61, cHigh: 90, iLow: 101, iHigh: 200, category: "Moderately Polluted" },
    { cLow: 91, cHigh: 120, iLow: 201, iHigh: 300, category: "Poor" },
    { cLow: 121, cHigh: 250, iLow: 301, iHigh: 400, category: "Very Poor" },
    { cLow: 251, cHigh: 380, iLow: 401, iHigh: 500, category: "Severe" },
  ],
  pm10: [
    { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50, category: "Good" },
    { cLow: 51, cHigh: 100, iLow: 51, iHigh: 100, category: "Satisfactory" },
    { cLow: 101, cHigh: 250, iLow: 101, iHigh: 200, category: "Moderately Polluted" },
    { cLow: 251, cHigh: 350, iLow: 201, iHigh: 300, category: "Poor" },
    { cLow: 351, cHigh: 430, iLow: 301, iHigh: 400, category: "Very Poor" },
    { cLow: 431, cHigh: 510, iLow: 401, iHigh: 500, category: "Severe" },
  ],
  no2: [
    { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50, category: "Good" },
    { cLow: 41, cHigh: 80, iLow: 51, iHigh: 100, category: "Satisfactory" },
    { cLow: 81, cHigh: 180, iLow: 101, iHigh: 200, category: "Moderately Polluted" },
    { cLow: 181, cHigh: 280, iLow: 201, iHigh: 300, category: "Poor" },
    { cLow: 281, cHigh: 400, iLow: 301, iHigh: 400, category: "Very Poor" },
    { cLow: 401, cHigh: 520, iLow: 401, iHigh: 500, category: "Severe" },
  ],
  o3: [
    { cLow: 0, cHigh: 50, iLow: 0, iHigh: 50, category: "Good" },
    { cLow: 51, cHigh: 100, iLow: 51, iHigh: 100, category: "Satisfactory" },
    { cLow: 101, cHigh: 168, iLow: 101, iHigh: 200, category: "Moderately Polluted" },
    { cLow: 169, cHigh: 208, iLow: 201, iHigh: 300, category: "Poor" },
    { cLow: 209, cHigh: 748, iLow: 301, iHigh: 400, category: "Very Poor" },
    { cLow: 749, cHigh: 948, iLow: 401, iHigh: 500, category: "Severe" },
  ],
  so2: [
    { cLow: 0, cHigh: 40, iLow: 0, iHigh: 50, category: "Good" },
    { cLow: 41, cHigh: 80, iLow: 51, iHigh: 100, category: "Satisfactory" },
    { cLow: 81, cHigh: 380, iLow: 101, iHigh: 200, category: "Moderately Polluted" },
    { cLow: 381, cHigh: 800, iLow: 201, iHigh: 300, category: "Poor" },
    { cLow: 801, cHigh: 1600, iLow: 301, iHigh: 400, category: "Very Poor" },
    { cLow: 1601, cHigh: 2400, iLow: 401, iHigh: 500, category: "Severe" },
  ],
  co: [
    { cLow: 0.0, cHigh: 1.0, iLow: 0, iHigh: 50, category: "Good" },
    { cLow: 1.1, cHigh: 2.0, iLow: 51, iHigh: 100, category: "Satisfactory" },
    { cLow: 2.1, cHigh: 10.0, iLow: 101, iHigh: 200, category: "Moderately Polluted" },
    { cLow: 10.1, cHigh: 17.0, iLow: 201, iHigh: 300, category: "Poor" },
    { cLow: 17.1, cHigh: 34.0, iLow: 301, iHigh: 400, category: "Very Poor" },
    { cLow: 34.1, cHigh: 51.0, iLow: 401, iHigh: 500, category: "Severe" },
  ],
};

/**
 * EPA Exposure Factors Handbook representative minute ventilation rates (L/min).
 */
export const VENTILATION_L_PER_MIN = {
  rest: 8,
  light: 20,
  vigorous: 70,
} as const;

export type ActivityLevel = keyof typeof VENTILATION_L_PER_MIN;

/**
 * Relative respiratory vulnerability / effective dose multipliers by sensitivity group
 * (accounts for body-mass-normalized minute ventilation, alveolar deposition, and airway reactivity).
 */
export const SENSITIVITY_DOSE_MULTIPLIERS: Readonly<Record<MemberSensitivity, number>> = {
  general: 1.0,
  elderly: 1.1,
  pregnant: 1.15,
  outdoor_worker: 1.2,
  asthma_copd: 1.25,
  infant_child: 1.3,
};

/**
 * Default daily outdoor hours by sensitivity when member.outdoorHoursDaily is omitted.
 */
export const DEFAULT_OUTDOOR_HOURS_BY_SENSITIVITY: Readonly<Record<MemberSensitivity, number>> = {
  general: 2.0,
  elderly: 1.0,
  pregnant: 1.5,
  asthma_copd: 1.0,
  infant_child: 1.5,
  outdoor_worker: 8.0,
};

/**
 * Real-world fit-adjusted particulate filtration efficiencies by mask type.
 */
export const MASK_FILTRATION_EFFICIENCY: Readonly<Record<MaskType, number>> = {
  none: 0,
  surgical: 0.4,
  n95_kn95: 0.95,
};

/**
 * Indoor/outdoor (I/O) PM2.5 infiltration ratios by envelope & air-cleaning configuration.
 */
export const INDOOR_IO_RATIOS = {
  naturalWindows: 0.75,
  sealed: 0.4,
  centralHvacFiltered: 0.3,
  hepaOrCorsiRosenthal: 0.15,
  dualHepaAndCorsiRosenthal: 0.1,
} as const;

export const BASE_VENTILATION_IO_RATIO: Readonly<Record<VentilationType, number>> = {
  natural_windows: INDOOR_IO_RATIOS.naturalWindows,
  cross_ventilation: INDOOR_IO_RATIOS.naturalWindows,
  mixed: 0.6,
  split_ac_recirculating: INDOOR_IO_RATIOS.sealed,
  central_hvac_filtered: INDOOR_IO_RATIOS.centralHvacFiltered,
};

/**
 * Typical 24-hour average indoor PM2.5 concentration additions (ug/m3) from indoor combustion sources.
 */
export const INDOOR_SOURCE_PM25_UG_M3 = {
  incense: 45,
  candles: 12,
  cookingGasWithoutHood: 35,
  cookingGasWithHood: 10,
  cookingBiomassWithoutHood: 90,
  cookingBiomassWithHood: 45,
  cookingElectricWithoutHood: 6,
  cookingElectricWithHood: 2,
} as const;

/**
 * DEFRA / US EPA transport emission factors per passenger-kilometer.
 */
export const COMMUTE_EMISSION_FACTORS: Readonly<
  Record<CommuteMode, { co2eKgPerKm: number; pm25MgPerKm: number; noxMgPerKm: number }>
> = {
  car_petrol_diesel: { co2eKgPerKm: 0.171, pm25MgPerKm: 12, noxMgPerKm: 220 },
  two_wheeler: { co2eKgPerKm: 0.103, pm25MgPerKm: 15, noxMgPerKm: 140 },
  car_ev: { co2eKgPerKm: 0.047, pm25MgPerKm: 3, noxMgPerKm: 15 },
  public_transit: { co2eKgPerKm: 0.042, pm25MgPerKm: 2.5, noxMgPerKm: 45 },
  walk_cycle: { co2eKgPerKm: 0, pm25MgPerKm: 0, noxMgPerKm: 0 },
  work_from_home: { co2eKgPerKm: 0, pm25MgPerKm: 0, noxMgPerKm: 0 },
};

/**
 * Weekly household cooking fuel emission factors (CO2e kg, PM2.5 mg, NOx mg per week).
 */
export const STOVE_WEEKLY_EMISSION_FACTORS: Readonly<
  Record<StoveType, { co2eKgPerWeek: number; pm25MgPerWeek: number; noxMgPerWeek: number }>
> = {
  biomass_solid_fuel: { co2eKgPerWeek: 35.0, pm25MgPerWeek: 42000, noxMgPerWeek: 18000 },
  lpg_gas: { co2eKgPerWeek: 9.8, pm25MgPerWeek: 450, noxMgPerWeek: 4200 },
  piped_natural_gas: { co2eKgPerWeek: 8.5, pm25MgPerWeek: 320, noxMgPerWeek: 3800 },
  mixed: { co2eKgPerWeek: 12.0, pm25MgPerWeek: 1800, noxMgPerWeek: 4500 },
  induction_electric: { co2eKgPerWeek: 3.6, pm25MgPerWeek: 40, noxMgPerWeek: 200 },
};

/**
 * Weekly indoor non-cooking combustion emission factors (incense sticks & paraffin/wax candles).
 */
export const INDOOR_COMBUSTION_WEEKLY_FACTORS = {
  incense: { co2eKgPerWeek: 0.6, pm25MgPerWeek: 1400, noxMgPerWeek: 450 },
  candles: { co2eKgPerWeek: 0.4, pm25MgPerWeek: 350, noxMgPerWeek: 150 },
} as const;

/**
 * Berkeley Earth PM2.5 mortality risk equivalence rule of thumb (22 ug/m3 24h PM2.5 ~ 1 cigarette/day).
 */
export const CIGARETTE_EQUIVALENT_PM25_UG_M3 = 22;

export const CIGARETTE_EQUIVALENT_CAVEAT =
  "Berkeley Earth rule of thumb (22 ug/m3 24-hr PM2.5 ~ 1 cigarette/day) is an epidemiological mortality risk equivalence for fine particulate exposure, not a literal chemical or toxicological equivalence to inhaling tobacco smoke.";
