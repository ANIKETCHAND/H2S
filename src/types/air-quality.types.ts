import { z } from "zod";

export const AqiStandardSchema = z.enum(["US_EPA", "INDIA_CPCB"]);
export type AqiStandard = z.infer<typeof AqiStandardSchema>;

export const InversionRiskSchema = z.enum(["low", "moderate", "high", "severe"]);
export type InversionRisk = z.infer<typeof InversionRiskSchema>;

export const PollutantKeySchema = z.enum(["pm25", "pm10", "no2", "o3", "so2", "co"]);
export type PollutantKey = z.infer<typeof PollutantKeySchema>;

export const PollutantMetricsSchema = z.object({
  pm25: z.number().nonnegative(),
  pm10: z.number().nonnegative(),
  no2: z.number().nonnegative(),
  o3: z.number().nonnegative(),
  so2: z.number().nonnegative(),
  co: z.number().nonnegative(),
  dust: z.number().nonnegative().optional(),
  aerosolOpticalDepth: z.number().nonnegative().optional(),
});
export type PollutantMetrics = z.infer<typeof PollutantMetricsSchema>;

export const WeatherDataSourceSchema = z.enum([
  "google-weather",
  "open-meteo",
  "deterministic-fallback",
]);
export type WeatherDataSource = z.infer<typeof WeatherDataSourceSchema>;

export const IndoorComfortLabelSchema = z.enum(["Dry", "Ideal", "Humid"]);
export type IndoorComfortLabel = z.infer<typeof IndoorComfortLabelSchema>;

export const PressureTendencySchema = z.enum(["rising", "steady", "falling"]);
export type PressureTendency = z.infer<typeof PressureTendencySchema>;

export const WeatherMetricsSchema = z.object({
  temperatureC: z.number(),
  feelsLikeC: z.number(),
  humidityPct: z.number().min(0).max(100),
  windSpeedKmh: z.number().nonnegative(),
  windDirectionDeg: z.number().min(0).max(360),
  windCompass: z.string().min(1),
  pressureHpa: z.number().nonnegative(),
  precipitationProbPct: z.number().min(0).max(100),
  uvIndex: z.number().nonnegative(),
  conditionText: z.string().min(1),
  weatherSource: WeatherDataSourceSchema,
  feelsLikeShadeC: z.number().optional(),
  windGustsKmh: z.number().nonnegative().optional(),
  dewPointC: z.number().optional(),
  indoorHumidityEstPct: z.number().min(0).max(100).optional(),
  indoorComfortLabel: IndoorComfortLabelSchema.optional(),
  pressureTendency: PressureTendencySchema.optional(),
  cloudCoverPct: z.number().min(0).max(100).optional(),
  visibilityKm: z.number().nonnegative().optional(),
  cloudCeilingM: z.number().nonnegative().nullable().optional(),
  uvIndexMax: z.number().nonnegative().optional(),
  solarBrightnessIndex: z.number().min(0).max(10).optional(),
});
export type WeatherMetrics = z.infer<typeof WeatherMetricsSchema>;

export const HourlyForecastPointSchema = z.object({
  timestampIso: z.string().min(1),
  hourLabel: z.string().min(1),
  aqi: z.number().int().nonnegative(),
  pm25: z.number().nonnegative(),
  pm10: z.number().nonnegative(),
  inversionRisk: InversionRiskSchema,
  temperatureC: z.number().optional(),
  windSpeedKmh: z.number().nonnegative().optional(),
  boundaryLayerHeightM: z.number().nonnegative().optional(),
  humidityPct: z.number().min(0).max(100).optional(),
  windDirectionDeg: z.number().min(0).max(360).optional(),
  conditionText: z.string().min(1).optional(),
  ventilationWindowOpen: z.boolean(),
  feelsLikeC: z.number().optional(),
  precipitationProbPct: z.number().min(0).max(100).optional(),
  precipitationMm: z.number().nonnegative().optional(),
  windGustsKmh: z.number().nonnegative().optional(),
  cloudCoverPct: z.number().min(0).max(100).optional(),
  uvIndex: z.number().nonnegative().optional(),
  dewPointC: z.number().optional(),
  visibilityKm: z.number().nonnegative().optional(),
  thunderstormProbPct: z.number().min(0).max(100).optional(),
  isDay: z.boolean().optional(),
});
export type HourlyForecastPoint = z.infer<typeof HourlyForecastPointSchema>;

export const MinuteCastStepSchema = z.object({
  timestampIso: z.string().min(1),
  precipMm: z.number().nonnegative(),
  weatherCode: z.number().int().nonnegative(),
  summary: z.string().min(1),
});
export type MinuteCastStep = z.infer<typeof MinuteCastStepSchema>;

export const SubDayPeriodKeySchema = z.enum([
  "morning",
  "afternoon",
  "evening",
  "overnight",
]);
export type SubDayPeriodKey = z.infer<typeof SubDayPeriodKeySchema>;

export const SubDayPeriodSchema = z.object({
  period: SubDayPeriodKeySchema,
  label: z.string().min(1),
  timeRangeLabel: z.string().min(1),
  conditionText: z.string().min(1),
  tempC: z.number(),
  feelsLikeC: z.number(),
  precipProbPct: z.number().min(0).max(100),
  thunderstormProbPct: z.number().min(0).max(100),
  windKmh: z.number().nonnegative(),
  gustKmh: z.number().nonnegative(),
  cloudCoverPct: z.number().min(0).max(100),
  pm25: z.number().nonnegative(),
  aqi: z.number().int().nonnegative(),
});
export type SubDayPeriod = z.infer<typeof SubDayPeriodSchema>;

export const DayNightHalfSchema = z.object({
  label: z.enum(["Day", "Night"]),
  conditionText: z.string().min(1),
  narrative: z.string().min(1),
  tempC: z.number(),
  tempMaxC: z.number(),
  tempMinC: z.number(),
  realFeelC: z.number(),
  realFeelShadeC: z.number().optional(),
  uvIndexMax: z.number().nonnegative(),
  solarBrightnessIndex: z.number().min(0).max(10),
  precipProbPct: z.number().min(0).max(100),
  thunderstormProbPct: z.number().min(0).max(100),
  precipMm: z.number().nonnegative(),
  cloudCoverPct: z.number().min(0).max(100),
  windSpeedKmh: z.number().nonnegative(),
  windGustsKmh: z.number().nonnegative(),
  windCompass: z.string().min(1),
});
export type DayNightHalf = z.infer<typeof DayNightHalfSchema>;

export const DayNightForecastSchema = z.object({
  daytime: DayNightHalfSchema,
  nighttime: DayNightHalfSchema,
});
export type DayNightForecast = z.infer<typeof DayNightForecastSchema>;

export const DailyForecastPointSchema = z.object({
  dateIso: z.string().min(1),
  dayLabel: z.string().min(1),
  weatherCode: z.number().int().nonnegative(),
  condition: z.string().min(1),
  tempMaxC: z.number(),
  tempMinC: z.number(),
  realFeelMaxC: z.number(),
  realFeelMinC: z.number(),
  precipProbPct: z.number().min(0).max(100),
  precipMm: z.number().nonnegative(),
  windMaxKmh: z.number().nonnegative(),
  gustMaxKmh: z.number().nonnegative(),
  windCompass: z.string().min(1).optional(),
  uvMax: z.number().nonnegative(),
  daylightDurationSec: z.number().nonnegative(),
  aqiPeak: z.number().int().nonnegative().optional(),
  pm25Peak: z.number().nonnegative().optional(),
  aqiCategory: z.string().min(1).optional(),
  aqAvailable: z.boolean(),
});
export type DailyForecastPoint = z.infer<typeof DailyForecastPointSchema>;

export const AstronomyMetricsSchema = z.object({
  sunriseIso: z.string().min(1),
  sunsetIso: z.string().min(1),
  daylightDurationSec: z.number().nonnegative(),
  sunshineDurationSec: z.number().nonnegative(),
  moonriseIso: z.string().min(1).optional(),
  moonsetIso: z.string().min(1).optional(),
  moonPhaseLabel: z.string().min(1),
  moonIlluminationPct: z.number().min(0).max(100).optional(),
});
export type AstronomyMetrics = z.infer<typeof AstronomyMetricsSchema>;

export const HealthOutlookKeySchema = z.enum([
  "asthma",
  "sinus_pressure",
  "dust_dander",
  "outdoor_running",
  "cycling",
  "driving_visibility",
  "window_airing",
  "pollen",
]);
export type HealthOutlookKey = z.infer<typeof HealthOutlookKeySchema>;

export const HealthOutlookTierSchema = z.enum([
  "Low",
  "Fair",
  "Good",
  "Moderate",
  "High",
  "Poor",
  "Very High",
  "Extreme",
]);
export type HealthOutlookTier = z.infer<typeof HealthOutlookTierSchema>;

export const HealthOutlookCardSchema = z.object({
  key: HealthOutlookKeySchema,
  label: z.string().min(1),
  category: z.enum(["respiratory", "activity", "home", "allergen"]),
  tier: HealthOutlookTierSchema,
  score: z.number().min(0).max(100),
  reason: z.string().min(1),
  available: z.boolean().optional(),
  note: z.string().min(1).optional(),
});
export type HealthOutlookCard = z.infer<typeof HealthOutlookCardSchema>;

export const PollenSummarySchema = z.object({
  available: z.boolean(),
  alder: z.number().nonnegative().optional(),
  birch: z.number().nonnegative().optional(),
  grass: z.number().nonnegative().optional(),
  mugwort: z.number().nonnegative().optional(),
  olive: z.number().nonnegative().optional(),
  ragweed: z.number().nonnegative().optional(),
  dominantType: z.string().optional(),
  note: z.string().min(1),
});
export type PollenSummary = z.infer<typeof PollenSummarySchema>;

export const AirQualityDataSourceSchema = z.enum([
  "google-air-quality",
  "open-meteo",
  "deterministic-fallback",
]);
export type AirQualityDataSource = z.infer<typeof AirQualityDataSourceSchema>;

export const AirQualityReportSchema = z.object({
  city: z.string().trim().min(1).max(120),
  country: z.string().trim().min(1).max(120),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  observedAtIso: z.string().min(1),
  source: AirQualityDataSourceSchema,
  standard: AqiStandardSchema,
  aqi: z.number().int().nonnegative(),
  usEpaAqi: z.number().int().nonnegative(),
  indiaCpcbAqi: z.number().int().nonnegative(),
  category: z.string().min(1),
  dominantPollutant: PollutantKeySchema,
  pollutants: PollutantMetricsSchema,
  weather: WeatherMetricsSchema,
  inversionRisk: InversionRiskSchema,
  inversionReason: z.string().min(1),
  bestVentilationWindow: z.string().min(1),
  healthAdvisory: z.string().min(1),
  hourlyForecast: z.array(HourlyForecastPointSchema),
  minuteCast: z.array(MinuteCastStepSchema).max(8).optional(),
  subDayPeriods: z.array(SubDayPeriodSchema).max(4).optional(),
  dayNight: DayNightForecastSchema.optional(),
  dailyForecast: z.array(DailyForecastPointSchema).max(5).optional(),
  astronomy: AstronomyMetricsSchema.optional(),
  allergyHealth: z.array(HealthOutlookCardSchema).optional(),
  pollen: PollenSummarySchema.optional(),
});
export type AirQualityReport = z.infer<typeof AirQualityReportSchema>;
