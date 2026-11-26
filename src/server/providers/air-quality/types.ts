import type {
  AirQualityDataSource,
  PollutantMetrics,
  WeatherMetrics,
} from "@/types/contracts";

export interface GeocodedLocation {
  city: string;
  country: string;
  lat: number;
  lon: number;
}

export interface HourlyTelemetrySlice {
  timestampIso: string;
  hourLabel: string;
  hourOfDay: number;
  pollutants: PollutantMetrics;
  temperatureC?: number;
  windSpeedKmh?: number;
  boundaryLayerHeightM?: number;
  humidityPct?: number;
  windDirectionDeg?: number;
  conditionText?: string;
}

export interface CachedTelemetry {
  city: string;
  country: string;
  lat: number;
  lon: number;
  observedAtIso: string;
  source: AirQualityDataSource;
  weather: WeatherMetrics;
  slices: HourlyTelemetrySlice[];
}
