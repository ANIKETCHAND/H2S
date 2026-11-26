import type { AirQualityDataSource, PollutantMetrics } from "@/types/contracts";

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
}

export interface CachedTelemetry {
  city: string;
  country: string;
  lat: number;
  lon: number;
  observedAtIso: string;
  source: AirQualityDataSource;
  slices: HourlyTelemetrySlice[];
}

export interface OpenMeteoWeatherHourly {
  utc_offset_seconds?: number;
  time?: string[];
  temperature_2m?: Array<number | null>;
  wind_speed_10m?: Array<number | null>;
  boundary_layer_height?: Array<number | null>;
}
