import { getServerConfig } from "@/config/server.config";
import { buildDeterministicWeatherBundle } from "@/server/providers/weather";
import { roundTo } from "@/utils/math";
import type { CachedTelemetry, GeocodedLocation, HourlyTelemetrySlice } from "./types";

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
      },
      temperatureC: weatherSlice?.temperatureC ?? (isAfternoonDip ? 18.5 : 9.0),
      windSpeedKmh:
        weatherSlice?.windSpeedKmh ??
        (isAfternoonDip ? 13.5 : isMorningPeak || isEveningTrap ? 3.8 : 7.2),
      boundaryLayerHeightM:
        weatherSlice?.boundaryLayerHeightM ??
        (isAfternoonDip ? 780 : isMorningPeak || isEveningTrap ? 155 : 340),
      humidityPct: weatherSlice?.humidityPct,
      windDirectionDeg: weatherSlice?.windDirectionDeg,
      conditionText: weatherSlice?.conditionText,
    });
  }

  return {
    city: loc.city,
    country: loc.country,
    lat: loc.lat,
    lon: loc.lon,
    observedAtIso: now.toISOString(),
    source: "deterministic-fallback",
    weather: weatherBundle.current,
    slices,
  };
}
