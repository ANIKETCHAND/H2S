import {
  assessInversionRisk,
  buildHealthAdvisory,
  computeIndiaCpcbAqi,
  computeUsEpaAqi,
  selectBestVentilationWindow,
} from "@/domain";
import { ExternalServiceError } from "@/errors";
import {
  AirQualityReportSchema,
  type AirQualityReport,
  type AqiStandard,
  type HourlyForecastPoint,
} from "@/types/contracts";
import type { CachedTelemetry } from "./types";

/**
 * Transforms normalized hourly pollutant/weather telemetry into a validated `AirQualityReport`
 * using the requested AQI breakpoint standard (`US_EPA` or `INDIA_CPCB`).
 */
export function buildAirQualityReportFromTelemetry(
  telemetry: CachedTelemetry,
  standard: AqiStandard
): AirQualityReport {
  const hourlyRaw: HourlyForecastPoint[] = telemetry.slices.map((slice) => {
    const epa = computeUsEpaAqi(slice.pollutants);
    const cpcb = computeIndiaCpcbAqi(slice.pollutants);
    const inv = assessInversionRisk({
      pm25: slice.pollutants.pm25,
      pm10: slice.pollutants.pm10,
      no2: slice.pollutants.no2,
      temperatureC: slice.temperatureC,
      windSpeedKmh: slice.windSpeedKmh,
      boundaryLayerHeightM: slice.boundaryLayerHeightM,
      hourOfDay: slice.hourOfDay,
    });

    return {
      timestampIso: slice.timestampIso,
      hourLabel: slice.hourLabel,
      aqi: standard === "INDIA_CPCB" ? cpcb.aqi : epa.aqi,
      pm25: slice.pollutants.pm25,
      pm10: slice.pollutants.pm10,
      inversionRisk: inv.risk,
      temperatureC: slice.temperatureC,
      windSpeedKmh: slice.windSpeedKmh,
      boundaryLayerHeightM: slice.boundaryLayerHeightM,
      humidityPct: slice.humidityPct,
      windDirectionDeg: slice.windDirectionDeg,
      conditionText: slice.conditionText,
      ventilationWindowOpen: false,
    };
  });

  const windowSelection = selectBestVentilationWindow(hourlyRaw);
  const openSet = new Set(windowSelection.openIndices);
  const hourlyForecast = hourlyRaw.map((point, index) => ({
    ...point,
    ventilationWindowOpen: openSet.has(index),
  }));

  const currentSlice = telemetry.slices[0];
  if (!currentSlice) {
    throw new ExternalServiceError("Telemetry contained zero hourly slices.");
  }

  const currentEpa = computeUsEpaAqi(currentSlice.pollutants);
  const currentCpcb = computeIndiaCpcbAqi(currentSlice.pollutants);
  const selectedResult = standard === "INDIA_CPCB" ? currentCpcb : currentEpa;

  const currentInversion = assessInversionRisk({
    pm25: currentSlice.pollutants.pm25,
    pm10: currentSlice.pollutants.pm10,
    no2: currentSlice.pollutants.no2,
    temperatureC: currentSlice.temperatureC,
    windSpeedKmh: currentSlice.windSpeedKmh,
    boundaryLayerHeightM: currentSlice.boundaryLayerHeightM,
    hourOfDay: currentSlice.hourOfDay,
  });

  const healthAdvisory = buildHealthAdvisory({
    standard,
    aqi: selectedResult.aqi,
    category: selectedResult.category,
    dominantPollutant: selectedResult.dominantPollutant,
    inversionRisk: currentInversion.risk,
    pm25: currentSlice.pollutants.pm25,
  });

  return AirQualityReportSchema.parse({
    city: telemetry.city,
    country: telemetry.country,
    lat: telemetry.lat,
    lon: telemetry.lon,
    observedAtIso: telemetry.observedAtIso,
    source: telemetry.source,
    standard,
    aqi: selectedResult.aqi,
    usEpaAqi: currentEpa.aqi,
    indiaCpcbAqi: currentCpcb.aqi,
    category: selectedResult.category,
    dominantPollutant: selectedResult.dominantPollutant,
    pollutants: currentSlice.pollutants,
    weather: telemetry.weather,
    inversionRisk: currentInversion.risk,
    inversionReason: currentInversion.reason,
    bestVentilationWindow: windowSelection.windowLabel,
    healthAdvisory,
    hourlyForecast,
  });
}
