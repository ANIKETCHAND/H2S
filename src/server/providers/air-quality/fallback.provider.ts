import { getServerConfig } from "@/config/server.config";
import {
  computeIndiaCpcbAqi,
  computeUsEpaAqi,
  isInEuropeanCamsDomain,
} from "@/domain";
import { buildDeterministicWeatherBundle } from "@/server/providers/weather";
import type { PollutantMetrics } from "@/types/contracts";
import { roundTo } from "@/utils/math";
import type {
  CachedTelemetry,
  DailyAqPeakSlice,
  GeocodedLocation,
  HourlyTelemetrySlice,
} from "./types";

/**
 * Generates a seasonal winter-smog fallback dataset when live upstream APIs fail or time out.
 */
export function buildDeterministicFallbackTelemetry(
  loc: GeocodedLocation
): CachedTelemetry {
  const { airQuality } = getServerConfig();
  const lower = loc.city.toLowerCase();
  const isSevereBasin =
    lower.includes("delhi") ||
    lower.includes("lahore") ||
    lower.includes("beijing") ||
    (loc.lat >= 24 && loc.lat <= 33 && loc.lon >= 70 && loc.lon <= 89);
  const isModerateCity =
    lower.includes("bengaluru") ||
    lower.includes("mumbai") ||
    lower.includes("salt lake");

  const basePm25 = isSevereBasin ? 145 : isModerateCity ? 48 : 26;
  const weatherBundle = buildDeterministicWeatherBundle(
    loc.lat,
    loc.lon,
    airQuality.forecastHours
  );
  const now = new Date();
  const slices: HourlyTelemetrySlice[] = [];

  for (let offset = 0; offset < airQuality.forecastHours; offset += 1) {
    const weatherSlice = weatherBundle.hourly[offset];
    const ts = new Date(now.getTime() + offset * 3600_000);
    const hourOfDay = ts.getUTCHours();
    const isAfternoonDip = hourOfDay >= 12 && hourOfDay <= 16;
    const isMorningPeak = hourOfDay >= 6 && hourOfDay <= 10;
    const isEveningTrap = hourOfDay >= 19 || hourOfDay <= 2;

    const factor = isAfternoonDip
      ? 0.58
      : isMorningPeak
        ? 1.25
        : isEveningTrap
          ? 1.3
          : 0.95;
    const pm25 = roundTo(basePm25 * factor, 1);

    slices.push({
      timestampIso: weatherSlice?.timestampIso ?? ts.toISOString(),
      hourLabel: `${String(hourOfDay).padStart(2, "0")}:00`,
      hourOfDay,
      pollutants: {
        pm25,
        pm10: roundTo(pm25 * 1.65, 1),
        no2: roundTo(isSevereBasin ? 64 * factor : 34 * factor, 1),
        o3: roundTo(isAfternoonDip ? 58 : 24, 1),
        so2: roundTo(isSevereBasin ? 19 : 9, 1),
        co: roundTo(isSevereBasin ? 1850 * factor : 720 * factor, 1),
        dust: roundTo(isSevereBasin ? 48 * factor : 18 * factor, 1),
        aerosolOpticalDepth: roundTo(isSevereBasin ? 0.85 : 0.28, 2),
      },
      temperatureC: weatherSlice?.temperatureC ?? (isAfternoonDip ? 18.5 : 9.0),
      feelsLikeC: weatherSlice?.feelsLikeC,
      windSpeedKmh:
        weatherSlice?.windSpeedKmh ??
        (isAfternoonDip ? 13.5 : isMorningPeak || isEveningTrap ? 3.8 : 7.2),
      windGustsKmh: weatherSlice?.windGustsKmh,
      boundaryLayerHeightM:
        weatherSlice?.boundaryLayerHeightM ??
        (isAfternoonDip ? 780 : isMorningPeak || isEveningTrap ? 155 : 340),
      humidityPct: weatherSlice?.humidityPct,
      dewPointC: weatherSlice?.dewPointC,
      windDirectionDeg: weatherSlice?.windDirectionDeg,
      conditionText: weatherSlice?.conditionText,
      precipitationProbPct: weatherSlice?.precipitationProbPct,
      precipitationMm: weatherSlice?.precipitationMm,
      cloudCoverPct: weatherSlice?.cloudCoverPct,
      uvIndex: weatherSlice?.uvIndex,
      visibilityKm: weatherSlice?.visibilityKm,
      thunderstormProbPct: weatherSlice?.thunderstormProbPct,
      isDay: weatherSlice?.isDay,
    });
  }

  const dailyAqPeaks: DailyAqPeakSlice[] = Array.from({ length: 5 }, (_, idx) => {
    const dayDt = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + idx)
    );
    const dateIso = dayDt.toISOString().slice(0, 10);
    const dayFactor = 1.25 - idx * 0.06;
    const pm25Peak = roundTo(basePm25 * dayFactor, 1);
    const peakPollutants: PollutantMetrics = {
      pm25: pm25Peak,
      pm10: roundTo(pm25Peak * 1.65, 1),
      no2: roundTo(isSevereBasin ? 72 : 36, 1),
      o3: 55,
      so2: isSevereBasin ? 19 : 9,
      co: isSevereBasin ? 2100 : 800,
    };
    return {
      dateIso,
      pm25Peak,
      usEpaAqiPeak: computeUsEpaAqi(peakPollutants).aqi,
      indiaCpcbAqiPeak: computeIndiaCpcbAqi(peakPollutants).aqi,
    };
  });

  const inEurope = isInEuropeanCamsDomain(loc.lat, loc.lon);

  return {
    city: loc.city,
    country: loc.country,
    lat: loc.lat,
    lon: loc.lon,
    observedAtIso: now.toISOString(),
    source: "deterministic-fallback",
    weather: weatherBundle.current,
    slices,
    dailyWeather: weatherBundle.daily,
    dailyAqPeaks,
    minuteCast: weatherBundle.minuteCast,
    astronomy: weatherBundle.astronomy,
    pollen: {
      available: false,
      note: inEurope
        ? "Offline fallback mode: live CAMS European pollen telemetry unavailable."
        : "Open-Meteo CAMS pollen forecasts cover Europe only; monitor Dust & Dander and PM10 outside Europe.",
    },
  };
}
