import type {
  DailyWeatherSlice,
} from "@/server/providers/weather";
import type {
  AirQualityDataSource,
  AstronomyMetrics,
  MinuteCastStep,
  PollenSummary,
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
  feelsLikeC?: number;
  windSpeedKmh?: number;
  windGustsKmh?: number;
  boundaryLayerHeightM?: number;
  humidityPct?: number;
  dewPointC?: number;
  windDirectionDeg?: number;
  conditionText?: string;
  precipitationProbPct?: number;
  precipitationMm?: number;
  cloudCoverPct?: number;
  uvIndex?: number;
  visibilityKm?: number;
  thunderstormProbPct?: number;
  isDay?: boolean;
}

export interface DailyAqPeakSlice {
  dateIso: string;
  pm25Peak: number;
  usEpaAqiPeak: number;
  indiaCpcbAqiPeak: number;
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
  dailyWeather?: DailyWeatherSlice[];
  dailyAqPeaks?: DailyAqPeakSlice[];
  minuteCast?: MinuteCastStep[];
  astronomy?: AstronomyMetrics;
  pollen?: PollenSummary;
  pressureDelta3hHpa?: number;
}
