import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CityNotFoundError, ExternalServiceError, ValidationError } from "@/errors";
import {
  buildAirQualityReportFromTelemetry,
  clearAirQualityCachesForTests,
  fetchGoogleAirQualityTelemetry,
  lookupLocationMetadata,
  resolveCityLocation,
  type CachedTelemetry,
} from "@/server/providers/air-quality";
import {
  buildDeterministicWeatherBundle,
  computeThunderstormProbPct,
  extractAstronomyFromDaily,
  fetchGoogleWeatherBundle,
  findCurrentHourIndex,
} from "@/server/providers/weather";

describe("Geocoder, Weather-Utils, Report Builder & Google Provider Headers", () => {
  const originalMapsKey = process.env.GOOGLE_MAPS_API_KEY;

  beforeEach(() => {
    delete process.env.GOOGLE_MAPS_API_KEY;
    clearAirQualityCachesForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalMapsKey === undefined) {
      delete process.env.GOOGLE_MAPS_API_KEY;
    } else {
      process.env.GOOGLE_MAPS_API_KEY = originalMapsKey;
    }
  });

  it("geocodes with Google ZERO_RESULTS, Open-Meteo comma country hints, offline fallback, and coalescing", async () => {
    // 1. Google ZERO_RESULTS -> CityNotFoundError
    process.env.GOOGLE_MAPS_API_KEY = "AIzaSyMockGeocodeKey123";
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ status: "ZERO_RESULTS", results: [] }), { status: 200 })
    );
    await expect(resolveCityLocation("NoSuchCityAnywhere")).rejects.toBeInstanceOf(
      CityNotFoundError
    );

    // 2. Open-Meteo comma country hint ("Paris, France") + single-flight coalescing
    delete process.env.GOOGLE_MAPS_API_KEY;
    clearAirQualityCachesForTests();

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("name=Paris%2C%20France")) {
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          results: [
            { name: "Paris", country: "United States", latitude: 33.66, longitude: -95.55 },
            { name: "Paris", country: "France", latitude: 48.8566, longitude: 2.3522 },
          ],
        }),
        { status: 200 }
      );
    });

    const paris = await resolveCityLocation("Paris, France");
    expect(paris).toEqual({
      city: "Paris",
      country: "France",
      lat: 48.8566,
      lon: 2.3522,
    });

    // Coalescing concurrent cold requests for Tokyo
    let tokyoCalls = 0;
    fetchSpy.mockImplementation(async () => {
      tokyoCalls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return new Response(
        JSON.stringify({
          results: [
            { name: "Tokyo", country: "Japan", latitude: 35.6762, longitude: 139.6503 },
          ],
        }),
        { status: 200 }
      );
    });

    const [t1, t2] = await Promise.all([
      resolveCityLocation("Tokyo"),
      resolveCityLocation("Tokyo"),
    ]);
    expect(tokyoCalls).toBe(1);
    expect(t1).toEqual(t2);

    // lookupLocationMetadata resolves from geocode cache or offline directory
    expect(lookupLocationMetadata(35.68, 139.65)).toEqual({
      city: "Tokyo",
      country: "Japan",
    });
    expect(lookupLocationMetadata(51.51, -0.13)).toEqual({
      city: "London",
      country: "United Kingdom",
    });
    expect(lookupLocationMetadata(0.01, 0.01)).toEqual({});

    // Offline directory fallback when Open-Meteo throws
    clearAirQualityCachesForTests();
    fetchSpy.mockRejectedValueOnce(new Error("Offline"));
    const offlineLondon = await resolveCityLocation("London");
    expect(offlineLondon.city).toBe("London");

    // Invalid city throws ValidationError
    await expect(resolveCityLocation("<script>")).rejects.toBeInstanceOf(ValidationError);
  });

  it("computes thunderstorm probabilities, timezone current hour index, and clean daily astronomy", () => {
    expect(computeThunderstormProbPct(400, 95, 50)).toBe(65);
    expect(computeThunderstormProbPct(120, 1, 80)).toBe(0);
    expect(computeThunderstormProbPct(1500, 3, 90)).toBeGreaterThan(30);

    const utcNowPlus5 = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 13);
    const idx = findCurrentHourIndex(["2000-01-01T00:00", `${utcNowPlus5}:00`], 5 * 3600);
    expect(idx).toBe(1);
    expect(findCurrentHourIndex([], 0)).toBe(0);

    const bundle = buildDeterministicWeatherBundle(28.6139, 77.209, 12);
    expect(bundle.daily).toBeDefined();
    expect(bundle.daily?.[0]).not.toHaveProperty("moonPhase");
    expect(extractAstronomyFromDaily([])).toBeUndefined();
    expect(extractAstronomyFromDaily(bundle.daily ?? [])?.moonPhaseLabel).toBeTruthy();
  });

  it("handles report-builder empty slices throw, missing dailyWeather, and pressureDelta3hHpa", () => {
    const baseTelemetry: CachedTelemetry = {
      city: "Delhi",
      country: "India",
      lat: 28.61,
      lon: 77.21,
      observedAtIso: "2026-11-26T08:00:00Z",
      source: "open-meteo",
      weather: {
        temperatureC: 14,
        feelsLikeC: 13,
        humidityPct: 60,
        windSpeedKmh: 8,
        windDirectionDeg: 270,
        windCompass: "W",
        pressureHpa: 1015,
        pressureTendency: "steady",
        precipitationProbPct: 0,
        uvIndex: 2,
        conditionText: "Clear",
        weatherSource: "open-meteo",
      },
      slices: [
        {
          timestampIso: "2026-11-26T08:00:00Z",
          hourLabel: "08:00",
          hourOfDay: 8,
          pollutants: { pm25: 35, pm10: 50, no2: 20, o3: 40, so2: 10, co: 400 },
        },
      ],
      pressureDelta3hHpa: 2.4,
    };

    expect(() =>
      buildAirQualityReportFromTelemetry({ ...baseTelemetry, slices: [] }, "US_EPA")
    ).toThrow(ExternalServiceError);

    const reportSteady = buildAirQualityReportFromTelemetry(
      { ...baseTelemetry, pressureDelta3hHpa: 0 },
      "US_EPA"
    );
    const reportJump = buildAirQualityReportFromTelemetry(baseTelemetry, "US_EPA");

    expect(reportJump.dailyForecast).toBeUndefined();
    const sinusSteady = reportSteady.allergyHealth?.find((c) => c.key === "sinus_pressure");
    const sinusJump = reportJump.allergyHealth?.find((c) => c.key === "sinus_pressure");
    expect((sinusJump?.score ?? 0) - (sinusSteady?.score ?? 0)).toBe(28);
  });

  it("sends X-Goog-Api-Key header (never ?key= URL param) and uses 3h forecast tendency + parallel BLH", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "AIzaSyHeaderAuthKeyTest123";

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input, init) => {
        const url = typeof input === "string" ? input : input.toString();
        const headers = new Headers(init?.headers);

        if (url.includes("weather.googleapis.com") || url.includes("airquality.googleapis.com")) {
          expect(url).not.toContain("key=");
          expect(headers.get("x-goog-api-key")).toBe("AIzaSyHeaderAuthKeyTest123");
        }

        if (url.includes("weather.googleapis.com/v1/currentConditions:lookup")) {
          return new Response(
            JSON.stringify({
              currentTime: "2026-11-26T10:00:00Z",
              weatherCondition: { description: { text: "Haze" } },
              temperature: { degrees: 15 },
              relativeHumidity: 60,
              airPressure: { meanSeaLevel: { value: 1018 } },
              wind: { speed: { value: 6 }, direction: { degrees: 270 } },
            }),
            { status: 200 }
          );
        }

        if (url.includes("weather.googleapis.com/v1/forecast/hours:lookup")) {
          return new Response(
            JSON.stringify({
              forecastHours: [
                { temperature: { degrees: 15 }, airPressure: { meanSeaLevel: { value: 1018 } } },
                { temperature: { degrees: 15 }, airPressure: { meanSeaLevel: { value: 1017.2 } } },
                { temperature: { degrees: 16 }, airPressure: { meanSeaLevel: { value: 1016.1 } } },
                { temperature: { degrees: 16 }, airPressure: { meanSeaLevel: { value: 1014.5 } } },
              ],
            }),
            { status: 200 }
          );
        }

        if (url.includes("weather.googleapis.com/v1/forecast/days:lookup")) {
          return new Response(JSON.stringify({ forecastDays: [] }), { status: 200 });
        }

        if (url.includes("airquality.googleapis.com/v1/currentConditions")) {
          return new Response(
            JSON.stringify({
              dateTime: "2026-11-26T10:00:00Z",
              pollutants: [{ code: "pm25", concentration: { value: 42, units: "MICROGRAMS_PER_CUBIC_METER" } }],
            }),
            { status: 200 }
          );
        }

        if (url.includes("airquality.googleapis.com/v1/forecast")) {
          return new Response(
            JSON.stringify({
              hourlyForecasts: [
                {
                  dateTime: "2026-11-26T10:00:00Z",
                  pollutants: [{ code: "pm25", concentration: { value: 42 } }],
                },
              ],
            }),
            { status: 200 }
          );
        }

        if (url.includes("api.open-meteo.com/v1/forecast")) {
          return new Response(
            JSON.stringify({
              utc_offset_seconds: 0,
              hourly: {
                time: ["2026-11-26T10:00"],
                temperature_2m: [15],
                boundary_layer_height: [280],
              },
            }),
            { status: 200 }
          );
        }

        return new Response("Not Found", { status: 404 });
      });

    const weather = await fetchGoogleWeatherBundle(28.61, 77.21, "AIzaSyHeaderAuthKeyTest123");
    expect(weather?.current.pressureTendency).toBe("falling");
    expect(weather?.pressureDelta3hHpa).toBe(-3.5);

    const aq = await fetchGoogleAirQualityTelemetry(
      { city: "New Delhi", country: "India", lat: 28.61, lon: 77.21 },
      "AIzaSyHeaderAuthKeyTest123"
    );
    expect(aq?.source).toBe("google-air-quality");
    expect(aq?.slices[0]?.boundaryLayerHeightM).toBe(280);
    expect(aq?.pressureDelta3hHpa).toBe(-3.5);
    expect(fetchSpy).toHaveBeenCalled();
  });
});
