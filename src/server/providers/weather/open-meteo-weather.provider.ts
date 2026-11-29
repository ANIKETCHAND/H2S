import { getServerConfig } from "@/config/server.config";
import {
  computeCloudCeilingM,
  computeDewPointC,
  computeFeelsLikeShade,
  computeIndoorHumidityEstimate,
  computePressureTendency,
  computeSolarBrightnessIndex,
} from "@/domain";
import { logger } from "@/server/logging/logger";
import type { AstronomyMetrics, MinuteCastStep } from "@/types/contracts";
import { clamp, clampNonNegative, roundTo } from "@/utils/math";
import type {
  DailyWeatherSlice,
  HourlyWeatherSlice,
  WeatherTelemetryBundle,
} from "./types";
import {
  computeThunderstormProbPct,
  degreesToCompass,
  findCurrentHourIndex,
  formatDailyLabel,
  formatMinuteCastSummary,
  moonPhaseToLabelAndIllumination,
  normalizeWindDegrees,
  wmoWeatherCodeToText,
} from "./weather-utils";

interface OpenMeteoWeatherResponse {
  utc_offset_seconds?: number;
  minutely_15?: {
    time?: string[];
    precipitation?: Array<number | null>;
    weather_code?: Array<number | null>;
  };
  hourly?: {
    time?: string[];
    temperature_2m?: Array<number | null>;
    apparent_temperature?: Array<number | null>;
    relative_humidity_2m?: Array<number | null>;
    dew_point_2m?: Array<number | null>;
    wind_speed_10m?: Array<number | null>;
    wind_gusts_10m?: Array<number | null>;
    wind_direction_10m?: Array<number | null>;
    pressure_msl?: Array<number | null>;
    surface_pressure?: Array<number | null>;
    precipitation_probability?: Array<number | null>;
    precipitation?: Array<number | null>;
    uv_index?: Array<number | null>;
    weather_code?: Array<number | null>;
    cloud_cover?: Array<number | null>;
    cloud_cover_low?: Array<number | null>;
    cloud_cover_mid?: Array<number | null>;
    cloud_cover_high?: Array<number | null>;
    visibility?: Array<number | null>;
    is_day?: Array<number | null>;
    shortwave_radiation?: Array<number | null>;
    cape?: Array<number | null>;
    boundary_layer_height?: Array<number | null>;
  };
  daily?: {
    time?: string[];
    weather_code?: Array<number | null>;
    temperature_2m_max?: Array<number | null>;
    temperature_2m_min?: Array<number | null>;
    apparent_temperature_max?: Array<number | null>;
    apparent_temperature_min?: Array<number | null>;
    sunrise?: Array<string | null>;
    sunset?: Array<string | null>;
    daylight_duration?: Array<number | null>;
    sunshine_duration?: Array<number | null>;
    uv_index_max?: Array<number | null>;
    precipitation_sum?: Array<number | null>;
    precipitation_probability_max?: Array<number | null>;
    wind_speed_10m_max?: Array<number | null>;
    wind_gusts_10m_max?: Array<number | null>;
    wind_direction_10m_dominant?: Array<number | null>;
    moonrise?: Array<string | null>;
    moonset?: Array<string | null>;
    moon_phase?: Array<number | null>;
  };
}

function finiteOrFallback(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function finiteOrUndefined(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * Fetches hourly, 15-minute MinuteCast, and 5-day daily meteorology + boundary-layer height
 * in a SINGLE HTTP request to the zero-key Open-Meteo Forecast API.
 */
export async function fetchOpenMeteoWeatherBundle(
  lat: number,
  lon: number
): Promise<WeatherTelemetryBundle | null> {
  const { airQuality, urls } = getServerConfig();
  const hourlyParams = [
    "temperature_2m",
    "apparent_temperature",
    "relative_humidity_2m",
    "dew_point_2m",
    "wind_speed_10m",
    "wind_gusts_10m",
    "wind_direction_10m",
    "pressure_msl",
    "surface_pressure",
    "precipitation_probability",
    "precipitation",
    "uv_index",
    "weather_code",
    "cloud_cover",
    "cloud_cover_low",
    "cloud_cover_mid",
    "cloud_cover_high",
    "visibility",
    "is_day",
    "shortwave_radiation",
    "cape",
    "boundary_layer_height",
  ].join(",");

  const dailyParams = [
    "weather_code",
    "temperature_2m_max",
    "temperature_2m_min",
    "apparent_temperature_max",
    "apparent_temperature_min",
    "sunrise",
    "sunset",
    "daylight_duration",
    "sunshine_duration",
    "uv_index_max",
    "precipitation_sum",
    "precipitation_probability_max",
    "wind_speed_10m_max",
    "wind_gusts_10m_max",
    "wind_direction_10m_dominant",
    "moonrise",
    "moonset",
    "moon_phase",
  ].join(",");

  const weatherUrl =
    `${urls.openMeteoWeather}?latitude=${lat}&longitude=${lon}` +
    `&hourly=${hourlyParams}` +
    `&daily=${dailyParams}` +
    `&minutely_15=precipitation,weather_code&forecast_minutely_15=8` +
    `&timezone=auto&forecast_days=${airQuality.weatherForecastDays}`;

  try {
    const res = await fetch(weatherUrl, {
      signal: AbortSignal.timeout(airQuality.fetchTimeoutMs),
    });
    if (!res.ok) {
      logger.warn("open-meteo-weather", `HTTP ${res.status} fetching weather`);
      return null;
    }

    const data = (await res.json()) as OpenMeteoWeatherResponse;
    const hourlyRaw = data.hourly;
    const times = hourlyRaw?.time ?? [];
    if (!hourlyRaw || times.length === 0) {
      return null;
    }

    const hourly: HourlyWeatherSlice[] = times.map((timestampIso, idx) => {
      const temperatureC = roundTo(
        finiteOrFallback(hourlyRaw.temperature_2m?.[idx], 16),
        1
      );
      const feelsLikeC = roundTo(
        finiteOrFallback(hourlyRaw.apparent_temperature?.[idx], temperatureC),
        1
      );
      const humidityPct = roundTo(
        clamp(finiteOrFallback(hourlyRaw.relative_humidity_2m?.[idx], 55), 0, 100),
        0
      );
      const rawDew = finiteOrUndefined(hourlyRaw.dew_point_2m?.[idx]);
      const dewPointC =
        rawDew !== undefined
          ? roundTo(rawDew, 1)
          : computeDewPointC(temperatureC, humidityPct);

      const windSpeedKmh = roundTo(
        clampNonNegative(hourlyRaw.wind_speed_10m?.[idx], 6),
        1
      );
      const rawGust = finiteOrUndefined(hourlyRaw.wind_gusts_10m?.[idx]);
      const windGustsKmh =
        rawGust !== undefined ? roundTo(clampNonNegative(rawGust), 1) : undefined;
      const windDirectionDeg = normalizeWindDegrees(hourlyRaw.wind_direction_10m?.[idx]);

      const rawMsl = finiteOrUndefined(hourlyRaw.pressure_msl?.[idx]);
      const rawSurface = finiteOrUndefined(hourlyRaw.surface_pressure?.[idx]);
      // Prefer pressure_msl over surface_pressure, falling back cleanly for minimal mocks
      const chosenPressure =
        rawMsl !== undefined && rawMsl > 0
          ? rawMsl
          : rawSurface !== undefined && rawSurface > 0
            ? rawSurface
            : 1013;
      const pressureHpa = roundTo(clampNonNegative(chosenPressure, 1013), 1);
      const pressureMslHpa =
        rawMsl !== undefined && rawMsl > 0 ? roundTo(rawMsl, 1) : pressureHpa;

      const precipitationProbPct = roundTo(
        clamp(finiteOrFallback(hourlyRaw.precipitation_probability?.[idx], 0), 0, 100),
        0
      );
      const rawPrecipMm = finiteOrUndefined(hourlyRaw.precipitation?.[idx]);
      const precipitationMm =
        rawPrecipMm !== undefined ? roundTo(clampNonNegative(rawPrecipMm), 2) : undefined;
      const uvIndex = roundTo(clampNonNegative(hourlyRaw.uv_index?.[idx], 1), 1);
      const weatherCodeRaw = finiteOrUndefined(hourlyRaw.weather_code?.[idx]);
      const conditionText = wmoWeatherCodeToText(weatherCodeRaw);

      const rawCloud = finiteOrUndefined(hourlyRaw.cloud_cover?.[idx]);
      const cloudCoverPct =
        rawCloud !== undefined ? roundTo(clamp(rawCloud, 0, 100), 0) : undefined;
      const rawCloudLow = finiteOrUndefined(hourlyRaw.cloud_cover_low?.[idx]);
      const cloudCoverLowPct =
        rawCloudLow !== undefined ? roundTo(clamp(rawCloudLow, 0, 100), 0) : undefined;
      const rawCloudMid = finiteOrUndefined(hourlyRaw.cloud_cover_mid?.[idx]);
      const cloudCoverMidPct =
        rawCloudMid !== undefined ? roundTo(clamp(rawCloudMid, 0, 100), 0) : undefined;
      const rawCloudHigh = finiteOrUndefined(hourlyRaw.cloud_cover_high?.[idx]);
      const cloudCoverHighPct =
        rawCloudHigh !== undefined ? roundTo(clamp(rawCloudHigh, 0, 100), 0) : undefined;

      const rawVisM = finiteOrUndefined(hourlyRaw.visibility?.[idx]);
      const visibilityKm =
        rawVisM !== undefined ? roundTo(clampNonNegative(rawVisM) / 1000, 1) : undefined;

      const rawIsDay = finiteOrUndefined(hourlyRaw.is_day?.[idx]);
      const isDay = rawIsDay !== undefined ? rawIsDay === 1 : undefined;
      const rawShortwave = finiteOrUndefined(hourlyRaw.shortwave_radiation?.[idx]);
      const shortwaveRadiationWm2 =
        rawShortwave !== undefined ? roundTo(clampNonNegative(rawShortwave), 1) : undefined;

      const feelsLikeShadeC =
        shortwaveRadiationWm2 !== undefined || isDay !== undefined
          ? computeFeelsLikeShade(feelsLikeC, shortwaveRadiationWm2, isDay)
          : undefined;

      const rawCape = finiteOrUndefined(hourlyRaw.cape?.[idx]);
      const capeJKg =
        rawCape !== undefined ? roundTo(clampNonNegative(rawCape), 0) : undefined;
      const thunderstormProbPct =
        capeJKg !== undefined || weatherCodeRaw !== undefined
          ? computeThunderstormProbPct(capeJKg, weatherCodeRaw, precipitationProbPct)
          : undefined;

      const rawBlh = finiteOrUndefined(hourlyRaw.boundary_layer_height?.[idx]);
      const boundaryLayerHeightM =
        rawBlh !== undefined ? clampNonNegative(rawBlh) : undefined;

      return {
        timestampIso,
        temperatureC,
        feelsLikeC,
        feelsLikeShadeC,
        humidityPct,
        dewPointC,
        windSpeedKmh,
        windGustsKmh,
        windDirectionDeg,
        windCompass: degreesToCompass(windDirectionDeg),
        pressureHpa,
        pressureMslHpa,
        precipitationProbPct,
        precipitationMm,
        uvIndex,
        conditionText,
        cloudCoverPct,
        cloudCoverLowPct,
        cloudCoverMidPct,
        cloudCoverHighPct,
        visibilityKm,
        isDay,
        shortwaveRadiationWm2,
        capeJKg,
        thunderstormProbPct,
        boundaryLayerHeightM,
      };
    });

    const currentIdx = findCurrentHourIndex(times, data.utc_offset_seconds ?? 0);
    const currentSlice = hourly[currentIdx] ?? hourly[0];
    if (!currentSlice) {
      return null;
    }

    // 3-hour barometric tendency: fall back to index 0 when currentIdx < 3 or array is short
    const prev3hIdx = currentIdx >= 3 ? currentIdx - 3 : 0;
    const prevSlice = hourly[prev3hIdx] ?? currentSlice;
    const currentMsl = currentSlice.pressureMslHpa ?? currentSlice.pressureHpa;
    const prevMsl = prevSlice.pressureMslHpa ?? prevSlice.pressureHpa;
    const pressureTendency = computePressureTendency(currentMsl, prevMsl);

    const dewPointC =
      currentSlice.dewPointC ??
      computeDewPointC(currentSlice.temperatureC, currentSlice.humidityPct);
    const indoorHumidity = computeIndoorHumidityEstimate(dewPointC);
    const cloudCeilingM = computeCloudCeilingM(
      currentSlice.temperatureC,
      dewPointC,
      currentSlice.cloudCoverLowPct,
      currentSlice.cloudCoverMidPct
    );
    const feelsLikeShadeC =
      currentSlice.feelsLikeShadeC ??
      computeFeelsLikeShade(
        currentSlice.feelsLikeC,
        currentSlice.shortwaveRadiationWm2,
        currentSlice.isDay
      );
    const solarBrightnessIndex = computeSolarBrightnessIndex(
      currentSlice.shortwaveRadiationWm2,
      currentSlice.cloudCoverPct,
      currentSlice.isDay
    );

    const dailyRaw = data.daily;
    const dailyTimes = dailyRaw?.time ?? [];
    const daily: DailyWeatherSlice[] = dailyTimes
      .slice(0, airQuality.weatherForecastDays)
      .map((dateIso, idx) => {
      const weatherCode = Math.round(
        clampNonNegative(dailyRaw?.weather_code?.[idx], 1)
      );
      const tempMaxC = roundTo(finiteOrFallback(dailyRaw?.temperature_2m_max?.[idx], 20), 1);
      const tempMinC = roundTo(finiteOrFallback(dailyRaw?.temperature_2m_min?.[idx], 10), 1);
      const realFeelMaxC = roundTo(
        finiteOrFallback(dailyRaw?.apparent_temperature_max?.[idx], tempMaxC),
        1
      );
      const realFeelMinC = roundTo(
        finiteOrFallback(dailyRaw?.apparent_temperature_min?.[idx], tempMinC),
        1
      );
      const precipProbPct = roundTo(
        clamp(finiteOrFallback(dailyRaw?.precipitation_probability_max?.[idx], 0), 0, 100),
        0
      );
      const precipMm = roundTo(
        clampNonNegative(dailyRaw?.precipitation_sum?.[idx], 0),
        1
      );
      const windMaxKmh = roundTo(
        clampNonNegative(dailyRaw?.wind_speed_10m_max?.[idx], 8),
        1
      );
      const gustMaxKmh = roundTo(
        clampNonNegative(dailyRaw?.wind_gusts_10m_max?.[idx], windMaxKmh * 1.4),
        1
      );
      const windDirectionDominantDeg = normalizeWindDegrees(
        dailyRaw?.wind_direction_10m_dominant?.[idx]
      );
      const uvMax = roundTo(clampNonNegative(dailyRaw?.uv_index_max?.[idx], 3), 1);
      const sunriseIso = dailyRaw?.sunrise?.[idx] ?? `${dateIso}T06:30:00Z`;
      const sunsetIso = dailyRaw?.sunset?.[idx] ?? `${dateIso}T17:45:00Z`;
      const daylightDurationSec = Math.round(
        clampNonNegative(dailyRaw?.daylight_duration?.[idx], 40500)
      );
      const sunshineDurationSec = Math.round(
        clampNonNegative(dailyRaw?.sunshine_duration?.[idx], 25000)
      );
      const moonriseRaw = dailyRaw?.moonrise?.[idx];
      const moonsetRaw = dailyRaw?.moonset?.[idx];
      const moon = moonPhaseToLabelAndIllumination(dailyRaw?.moon_phase?.[idx]);

      return {
        dateIso,
        dayLabel: formatDailyLabel(dateIso, idx),
        weatherCode,
        condition: wmoWeatherCodeToText(weatherCode),
        tempMaxC,
        tempMinC,
        realFeelMaxC,
        realFeelMinC,
        precipProbPct,
        precipMm,
        windMaxKmh,
        gustMaxKmh,
        windDirectionDominantDeg,
        windCompass: degreesToCompass(windDirectionDominantDeg),
        uvMax,
        sunriseIso,
        sunsetIso,
        daylightDurationSec,
        sunshineDurationSec,
        moonriseIso: typeof moonriseRaw === "string" && moonriseRaw.length > 0 ? moonriseRaw : undefined,
        moonsetIso: typeof moonsetRaw === "string" && moonsetRaw.length > 0 ? moonsetRaw : undefined,
        moonPhaseLabel: moon.moonPhaseLabel,
        moonIlluminationPct: moon.moonIlluminationPct,
      };
    });

    const minuteRaw = data.minutely_15;
    const minuteTimes = minuteRaw?.time ?? [];
    const minuteCast: MinuteCastStep[] | undefined =
      minuteTimes.length > 0
        ? minuteTimes.slice(0, 8).map((timestampIso, idx) => {
            const precipMm = roundTo(
              clampNonNegative(minuteRaw?.precipitation?.[idx], 0),
              2
            );
            const weatherCode = Math.round(
              clampNonNegative(minuteRaw?.weather_code?.[idx], 0)
            );
            return {
              timestampIso,
              precipMm,
              weatherCode,
              summary: formatMinuteCastSummary(precipMm, weatherCode),
            };
          })
        : undefined;

    const uvSliceWindow = hourly.slice(currentIdx, currentIdx + 24);
    const uvIndexMax =
      daily[0]?.uvMax ??
      roundTo(
        Math.max(...uvSliceWindow.map((h) => h.uvIndex), currentSlice.uvIndex),
        1
      );

    const day0 = daily[0];
    const astronomy: AstronomyMetrics | undefined = day0
      ? {
          sunriseIso: day0.sunriseIso,
          sunsetIso: day0.sunsetIso,
          daylightDurationSec: day0.daylightDurationSec,
          sunshineDurationSec: day0.sunshineDurationSec,
          moonriseIso: day0.moonriseIso,
          moonsetIso: day0.moonsetIso,
          moonPhaseLabel: day0.moonPhaseLabel,
          moonIlluminationPct: day0.moonIlluminationPct,
        }
      : undefined;

    return {
      utcOffsetSeconds: data.utc_offset_seconds,
      current: {
        temperatureC: currentSlice.temperatureC,
        feelsLikeC: currentSlice.feelsLikeC,
        feelsLikeShadeC,
        humidityPct: currentSlice.humidityPct,
        dewPointC,
        indoorHumidityEstPct: indoorHumidity.indoorHumidityEstPct,
        indoorComfortLabel: indoorHumidity.indoorComfortLabel,
        windSpeedKmh: currentSlice.windSpeedKmh,
        windGustsKmh: currentSlice.windGustsKmh,
        windDirectionDeg: currentSlice.windDirectionDeg,
        windCompass: currentSlice.windCompass,
        pressureHpa: currentSlice.pressureHpa,
        pressureTendency,
        precipitationProbPct: currentSlice.precipitationProbPct,
        uvIndex: currentSlice.uvIndex,
        uvIndexMax,
        cloudCoverPct: currentSlice.cloudCoverPct,
        visibilityKm: currentSlice.visibilityKm,
        cloudCeilingM,
        solarBrightnessIndex,
        conditionText: currentSlice.conditionText,
        weatherSource: "open-meteo",
      },
      hourly,
      daily: daily.length > 0 ? daily : undefined,
      minuteCast,
      astronomy,
    };
  } catch (error) {
    logger.warn("open-meteo-weather", "Failed to fetch weather meteorology", error);
    return null;
  }
}
