import {
  assessInversionRisk,
  buildHealthAdvisory,
  computeFeelsLikeShade,
  computeHealthAndActivityOutlook,
  computeIndiaCpcbAqi,
  computeSolarBrightnessIndex,
  computeUsEpaAqi,
  selectBestVentilationWindow,
} from "@/domain";
import { ExternalServiceError } from "@/errors";
import {
  AirQualityReportSchema,
  type AirQualityReport,
  type AqiStandard,
  type AstronomyMetrics,
  type DailyForecastPoint,
  type DayNightForecast,
  type HourlyForecastPoint,
  type MinuteCastStep,
  type SubDayPeriod,
  type SubDayPeriodKey,
} from "@/types/contracts";
import { roundTo } from "@/utils/math";
import type { CachedTelemetry, DailyAqPeakSlice, HourlyTelemetrySlice } from "./types";

function categoryForStandardAqi(aqi: number, standard: AqiStandard): string {
  if (standard === "INDIA_CPCB") {
    if (aqi <= 50) return "Good";
    if (aqi <= 100) return "Satisfactory";
    if (aqi <= 200) return "Moderately Polluted";
    if (aqi <= 300) return "Poor";
    if (aqi <= 400) return "Very Poor";
    return "Severe";
  }
  if (aqi <= 50) return "Good";
  if (aqi <= 100) return "Moderate";
  if (aqi <= 150) return "Unhealthy for Sensitive Groups";
  if (aqi <= 200) return "Unhealthy";
  if (aqi <= 300) return "Very Unhealthy";
  return "Hazardous";
}

function avgNumber(values: Array<number | undefined>, fallback: number): number {
  const valid = values.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  if (valid.length === 0) return fallback;
  return valid.reduce((sum, n) => sum + n, 0) / valid.length;
}

function maxNumber(values: Array<number | undefined>, fallback: number): number {
  const valid = values.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  if (valid.length === 0) return fallback;
  return Math.max(...valid);
}

function minNumber(values: Array<number | undefined>, fallback: number): number {
  const valid = values.filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  if (valid.length === 0) return fallback;
  return Math.min(...valid);
}

function buildSubDayPeriods(
  telemetry: CachedTelemetry,
  hourlyForecast: HourlyForecastPoint[]
): SubDayPeriod[] {
  const specs: Array<{
    period: SubDayPeriodKey;
    label: string;
    timeRangeLabel: string;
    matches: (h: number) => boolean;
  }> = [
    {
      period: "morning",
      label: "Morning",
      timeRangeLabel: "06:00–11:59",
      matches: (h) => h >= 6 && h <= 11,
    },
    {
      period: "afternoon",
      label: "Afternoon",
      timeRangeLabel: "12:00–17:59",
      matches: (h) => h >= 12 && h <= 17,
    },
    {
      period: "evening",
      label: "Evening",
      timeRangeLabel: "18:00–22:59",
      matches: (h) => h >= 18 && h <= 22,
    },
    {
      period: "overnight",
      label: "Overnight",
      timeRangeLabel: "23:00–05:59",
      matches: (h) => h >= 23 || h <= 5,
    },
  ];

  const fallbackSlice = telemetry.slices[0]!;
  const fallbackPoint = hourlyForecast[0]!;

  return specs.map((spec) => {
    const matchingPairs = telemetry.slices
      .map((slice, idx) => ({ slice, point: hourlyForecast[idx] }))
      .filter((pair) => spec.matches(pair.slice.hourOfDay));

    const slices =
      matchingPairs.length > 0
        ? matchingPairs.map((p) => p.slice)
        : [fallbackSlice];
    const points =
      matchingPairs.length > 0
        ? matchingPairs
            .map((p) => p.point)
            .filter((p): p is HourlyForecastPoint => Boolean(p))
        : [fallbackPoint];

    const repSlice = slices[Math.floor(slices.length / 2)] ?? fallbackSlice;
    const tempC = roundTo(
      avgNumber(
        slices.map((s) => s.temperatureC),
        telemetry.weather.temperatureC
      ),
      1
    );
    const feelsLikeC = roundTo(
      avgNumber(
        slices.map((s) => s.feelsLikeC ?? s.temperatureC),
        telemetry.weather.feelsLikeC
      ),
      1
    );
    const windKmh = roundTo(
      avgNumber(
        slices.map((s) => s.windSpeedKmh),
        telemetry.weather.windSpeedKmh
      ),
      1
    );
    const gustKmh = roundTo(
      maxNumber(
        slices.map((s) => s.windGustsKmh ?? (s.windSpeedKmh !== undefined ? s.windSpeedKmh * 1.35 : undefined)),
        telemetry.weather.windGustsKmh ?? windKmh * 1.35
      ),
      1
    );

    return {
      period: spec.period,
      label: spec.label,
      timeRangeLabel: spec.timeRangeLabel,
      conditionText: repSlice.conditionText ?? telemetry.weather.conditionText,
      tempC,
      feelsLikeC,
      precipProbPct: Math.round(
        maxNumber(
          slices.map((s) => s.precipitationProbPct),
          telemetry.weather.precipitationProbPct
        )
      ),
      thunderstormProbPct: Math.round(
        maxNumber(
          slices.map((s) => s.thunderstormProbPct),
          0
        )
      ),
      windKmh,
      gustKmh,
      cloudCoverPct: Math.round(
        avgNumber(
          slices.map((s) => s.cloudCoverPct),
          telemetry.weather.cloudCoverPct ?? 25
        )
      ),
      pm25: roundTo(
        avgNumber(
          points.map((p) => p.pm25),
          fallbackPoint.pm25
        ),
        1
      ),
      aqi: Math.round(
        avgNumber(
          points.map((p) => p.aqi),
          fallbackPoint.aqi
        )
      ),
    };
  });
}

function buildDayNightForecast(
  telemetry: CachedTelemetry
): DayNightForecast {
  const daySlices = telemetry.slices.filter(
    (s) => s.hourOfDay >= 6 && s.hourOfDay <= 18
  );
  const nightSlices = telemetry.slices.filter(
    (s) => s.hourOfDay >= 19 || s.hourOfDay <= 5
  );

  const dayList: HourlyTelemetrySlice[] =
    daySlices.length > 0 ? daySlices : telemetry.slices;
  const nightList: HourlyTelemetrySlice[] =
    nightSlices.length > 0 ? nightSlices : telemetry.slices;

  const day0 = telemetry.dailyWeather?.[0];
  const dayMaxTemp = roundTo(
    day0?.tempMaxC ??
      maxNumber(
        dayList.map((s) => s.temperatureC),
        telemetry.weather.temperatureC
      ),
    1
  );
  const dayMinTemp = roundTo(
    minNumber(
      dayList.map((s) => s.temperatureC),
      telemetry.weather.temperatureC
    ),
    1
  );
  const dayRealFeel = roundTo(
    day0?.realFeelMaxC ??
      maxNumber(
        dayList.map((s) => s.feelsLikeC ?? s.temperatureC),
        telemetry.weather.feelsLikeC
      ),
    1
  );
  const dayUvMax = roundTo(
    day0?.uvMax ??
      maxNumber(
        dayList.map((s) => s.uvIndex),
        telemetry.weather.uvIndexMax ?? telemetry.weather.uvIndex
      ),
    1
  );
  const dayCloud = Math.round(
    avgNumber(
      dayList.map((s) => s.cloudCoverPct),
      telemetry.weather.cloudCoverPct ?? 25
    )
  );
  const daySolar =
    telemetry.weather.solarBrightnessIndex ??
    computeSolarBrightnessIndex(undefined, dayCloud, true);
  const dayPrecipProb = Math.round(
    day0?.precipProbPct ??
      maxNumber(
        dayList.map((s) => s.precipitationProbPct),
        telemetry.weather.precipitationProbPct
      )
  );
  const dayThunder = Math.round(
    day0?.thunderstormProbPct ??
      maxNumber(
        dayList.map((s) => s.thunderstormProbPct),
        0
      )
  );
  const dayPrecipMm = roundTo(
    day0?.precipMm ??
      dayList.reduce((acc, s) => acc + (s.precipitationMm ?? 0), 0),
    1
  );
  const dayWind = roundTo(
    day0?.windMaxKmh ??
      maxNumber(
        dayList.map((s) => s.windSpeedKmh),
        telemetry.weather.windSpeedKmh
      ),
    1
  );
  const dayGust = roundTo(
    day0?.gustMaxKmh ??
      maxNumber(
        dayList.map((s) => s.windGustsKmh),
        telemetry.weather.windGustsKmh ?? dayWind * 1.4
      ),
    1
  );
  const dayCondition =
    day0?.condition ??
    dayList[Math.floor(dayList.length / 2)]?.conditionText ??
    telemetry.weather.conditionText;
  const dayShade =
    telemetry.weather.feelsLikeShadeC ?? computeFeelsLikeShade(dayRealFeel, 520, true);

  const nightMinTemp = roundTo(
    day0?.tempMinC ??
      minNumber(
        nightList.map((s) => s.temperatureC),
        telemetry.weather.temperatureC
      ),
    1
  );
  const nightMaxTemp = roundTo(
    maxNumber(
      nightList.map((s) => s.temperatureC),
      telemetry.weather.temperatureC
    ),
    1
  );
  const nightRealFeel = roundTo(
    day0?.realFeelMinC ??
      minNumber(
        nightList.map((s) => s.feelsLikeC ?? s.temperatureC),
        telemetry.weather.feelsLikeC
      ),
    1
  );
  const nightCloud = Math.round(
    avgNumber(
      nightList.map((s) => s.cloudCoverPct),
      telemetry.weather.cloudCoverPct ?? 30
    )
  );
  const nightPrecipProb = Math.round(
    maxNumber(
      nightList.map((s) => s.precipitationProbPct),
      telemetry.weather.precipitationProbPct
    )
  );
  const nightThunder = Math.round(
    maxNumber(
      nightList.map((s) => s.thunderstormProbPct),
      0
    )
  );
  const nightPrecipMm = roundTo(
    nightList.reduce((acc, s) => acc + (s.precipitationMm ?? 0), 0),
    1
  );
  const nightWind = roundTo(
    avgNumber(
      nightList.map((s) => s.windSpeedKmh),
      telemetry.weather.windSpeedKmh
    ),
    1
  );
  const nightGust = roundTo(
    maxNumber(
      nightList.map((s) => s.windGustsKmh),
      telemetry.weather.windGustsKmh ?? nightWind * 1.35
    ),
    1
  );
  const nightCondition =
    nightList[Math.floor(nightList.length / 2)]?.conditionText ??
    telemetry.weather.conditionText;

  return {
    daytime: {
      label: "Day",
      conditionText: dayCondition,
      narrative: `${dayCondition}; high ${dayMaxTemp} C (RealFeel ${dayRealFeel} C, Shade ${dayShade} C), ${dayWind} km/h ${telemetry.weather.windCompass} winds, UV max ${dayUvMax}.`,
      tempC: dayMaxTemp,
      tempMaxC: dayMaxTemp,
      tempMinC: dayMinTemp,
      realFeelC: dayRealFeel,
      realFeelShadeC: dayShade,
      uvIndexMax: dayUvMax,
      solarBrightnessIndex: daySolar,
      precipProbPct: dayPrecipProb,
      thunderstormProbPct: dayThunder,
      precipMm: dayPrecipMm,
      cloudCoverPct: dayCloud,
      windSpeedKmh: dayWind,
      windGustsKmh: dayGust,
      windCompass: day0?.windCompass ?? telemetry.weather.windCompass,
    },
    nighttime: {
      label: "Night",
      conditionText: nightCondition,
      narrative: `${nightCondition}; low ${nightMinTemp} C (RealFeel ${nightRealFeel} C), ${nightCloud}% cloud cover, ${nightPrecipProb}% precip chance.`,
      tempC: nightMinTemp,
      tempMaxC: nightMaxTemp,
      tempMinC: nightMinTemp,
      realFeelC: nightRealFeel,
      realFeelShadeC: nightRealFeel,
      uvIndexMax: 0,
      solarBrightnessIndex: 0,
      precipProbPct: nightPrecipProb,
      thunderstormProbPct: nightThunder,
      precipMm: nightPrecipMm,
      cloudCoverPct: nightCloud,
      windSpeedKmh: nightWind,
      windGustsKmh: nightGust,
      windCompass: telemetry.weather.windCompass,
    },
  };
}

function buildDailyForecastPoints(
  telemetry: CachedTelemetry,
  standard: AqiStandard
): DailyForecastPoint[] | undefined {
  const dailyWeather = telemetry.dailyWeather;
  if (!dailyWeather || dailyWeather.length === 0) {
    return undefined;
  }

  const aqByDate = new Map<string, DailyAqPeakSlice>();
  for (const peak of telemetry.dailyAqPeaks ?? []) {
    aqByDate.set(peak.dateIso, peak);
  }

  const scopedDaily =
    aqByDate.size > 0
      ? dailyWeather.filter((day) => aqByDate.has(day.dateIso))
      : dailyWeather;

  return scopedDaily.slice(0, 5).map((day) => {
    const aq = aqByDate.get(day.dateIso);
    const aqiPeak = aq
      ? standard === "INDIA_CPCB"
        ? aq.indiaCpcbAqiPeak
        : aq.usEpaAqiPeak
      : undefined;

    return {
      dateIso: day.dateIso,
      dayLabel: day.dayLabel,
      weatherCode: day.weatherCode,
      condition: day.condition,
      tempMaxC: day.tempMaxC,
      tempMinC: day.tempMinC,
      realFeelMaxC: day.realFeelMaxC,
      realFeelMinC: day.realFeelMinC,
      precipProbPct: day.precipProbPct,
      precipMm: day.precipMm,
      windMaxKmh: day.windMaxKmh,
      gustMaxKmh: day.gustMaxKmh,
      windCompass: day.windCompass,
      uvMax: day.uvMax,
      daylightDurationSec: day.daylightDurationSec,
      ...(aqiPeak !== undefined
        ? {
            aqiPeak,
            pm25Peak: aq!.pm25Peak,
            aqiCategory: categoryForStandardAqi(aqiPeak, standard),
            aqAvailable: true,
          }
        : {
            aqAvailable: false,
          }),
    };
  });
}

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
      ...(slice.feelsLikeC !== undefined ? { feelsLikeC: slice.feelsLikeC } : {}),
      ...(slice.precipitationProbPct !== undefined
        ? { precipitationProbPct: slice.precipitationProbPct }
        : {}),
      ...(slice.precipitationMm !== undefined
        ? { precipitationMm: slice.precipitationMm }
        : {}),
      ...(slice.windGustsKmh !== undefined
        ? { windGustsKmh: slice.windGustsKmh }
        : {}),
      ...(slice.cloudCoverPct !== undefined
        ? { cloudCoverPct: slice.cloudCoverPct }
        : {}),
      ...(slice.uvIndex !== undefined ? { uvIndex: slice.uvIndex } : {}),
      ...(slice.dewPointC !== undefined ? { dewPointC: slice.dewPointC } : {}),
      ...(slice.visibilityKm !== undefined ? { visibilityKm: slice.visibilityKm } : {}),
      ...(slice.thunderstormProbPct !== undefined
        ? { thunderstormProbPct: slice.thunderstormProbPct }
        : {}),
      ...(slice.isDay !== undefined ? { isDay: slice.isDay } : {}),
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

  const subDayPeriods = buildSubDayPeriods(telemetry, hourlyForecast);
  const dayNight = buildDayNightForecast(telemetry);
  const dailyForecast = buildDailyForecastPoints(telemetry, standard);
  const minuteCast: MinuteCastStep[] | undefined =
    telemetry.minuteCast && telemetry.minuteCast.length > 0
      ? telemetry.minuteCast.slice(0, 8)
      : undefined;
  const astronomy: AstronomyMetrics | undefined = telemetry.astronomy;

  const allergyHealth = computeHealthAndActivityOutlook({
    lat: telemetry.lat,
    lon: telemetry.lon,
    usEpaAqi: currentEpa.aqi,
    pm25: currentSlice.pollutants.pm25,
    pm10: currentSlice.pollutants.pm10,
    no2: currentSlice.pollutants.no2,
    o3: currentSlice.pollutants.o3,
    so2: currentSlice.pollutants.so2,
    dust: currentSlice.pollutants.dust,
    aerosolOpticalDepth: currentSlice.pollutants.aerosolOpticalDepth,
    inversionRisk: currentInversion.risk,
    temperatureC: telemetry.weather.temperatureC,
    feelsLikeC: telemetry.weather.feelsLikeC,
    humidityPct: telemetry.weather.humidityPct,
    dewPointC: telemetry.weather.dewPointC,
    windSpeedKmh: telemetry.weather.windSpeedKmh,
    windGustsKmh: telemetry.weather.windGustsKmh,
    visibilityKm: telemetry.weather.visibilityKm,
    precipProbPct: telemetry.weather.precipitationProbPct,
    precipMm: currentSlice.precipitationMm,
    thunderstormProbPct: currentSlice.thunderstormProbPct,
    pressureTendency: telemetry.weather.pressureTendency,
    pollen: telemetry.pollen,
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
    ...(minuteCast ? { minuteCast } : {}),
    subDayPeriods,
    dayNight,
    ...(dailyForecast ? { dailyForecast } : {}),
    ...(astronomy ? { astronomy } : {}),
    allergyHealth,
    ...(telemetry.pollen ? { pollen: telemetry.pollen } : {}),
  });
}
