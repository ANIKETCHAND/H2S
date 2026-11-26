import type { WeatherMetrics } from "@/types/contracts";

export interface HourlyWeatherSlice {
  timestampIso: string;
  temperatureC: number;
  feelsLikeC: number;
  humidityPct: number;
  windSpeedKmh: number;
  windDirectionDeg: number;
  windCompass: string;
  pressureHpa: number;
  precipitationProbPct: number;
  uvIndex: number;
  conditionText: string;
  boundaryLayerHeightM?: number;
}

export interface WeatherTelemetryBundle {
  current: WeatherMetrics;
  hourly: HourlyWeatherSlice[];
  utcOffsetSeconds?: number;
}
