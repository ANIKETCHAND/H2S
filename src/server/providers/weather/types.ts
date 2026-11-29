import type {
  AstronomyMetrics,
  MinuteCastStep,
  WeatherMetrics,
} from "@/types/contracts";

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
  feelsLikeShadeC?: number;
  dewPointC?: number;
  windGustsKmh?: number;
  pressureMslHpa?: number;
  precipitationMm?: number;
  cloudCoverPct?: number;
  cloudCoverLowPct?: number;
  cloudCoverMidPct?: number;
  cloudCoverHighPct?: number;
  visibilityKm?: number;
  isDay?: boolean;
  shortwaveRadiationWm2?: number;
  capeJKg?: number;
  thunderstormProbPct?: number;
}

export interface DailyWeatherSlice {
  dateIso: string;
  dayLabel: string;
  weatherCode: number;
  condition: string;
  tempMaxC: number;
  tempMinC: number;
  realFeelMaxC: number;
  realFeelMinC: number;
  precipProbPct: number;
  precipMm: number;
  windMaxKmh: number;
  gustMaxKmh: number;
  windDirectionDominantDeg?: number;
  windCompass?: string;
  uvMax: number;
  sunriseIso: string;
  sunsetIso: string;
  daylightDurationSec: number;
  sunshineDurationSec: number;
  moonriseIso?: string;
  moonsetIso?: string;
  moonPhaseLabel: string;
  moonIlluminationPct?: number;
  thunderstormProbPct?: number;
  cloudCoverPct?: number;
}

export interface WeatherTelemetryBundle {
  current: WeatherMetrics;
  hourly: HourlyWeatherSlice[];
  daily?: DailyWeatherSlice[];
  minuteCast?: MinuteCastStep[];
  astronomy?: AstronomyMetrics;
  utcOffsetSeconds?: number;
  pressureDelta3hHpa?: number;
}
