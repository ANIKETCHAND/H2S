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
});
export type PollutantMetrics = z.infer<typeof PollutantMetricsSchema>;

export const WeatherDataSourceSchema = z.enum([
  "google-weather",
  "open-meteo",
  "deterministic-fallback",
]);
export type WeatherDataSource = z.infer<typeof WeatherDataSourceSchema>;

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
});
export type HourlyForecastPoint = z.infer<typeof HourlyForecastPointSchema>;

export const AirQualityDataSourceSchema = z.enum([
  "google-air-quality",
  "open-meteo",
  "deterministic-fallback",
]);
export type AirQualityDataSource = z.infer<typeof AirQualityDataSourceSchema>;

export const AirQualityReportSchema = z.object({
  city: z.string().min(1),
  country: z.string().min(1),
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
});
export type AirQualityReport = z.infer<typeof AirQualityReportSchema>;
