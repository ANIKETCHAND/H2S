import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearOAuthStateCookie,
  createOAuthStateToken,
  createSessionToken,
  generatePkcePair,
  isHttpsRequest,
  sanitizeRedirectPath,
  verifyOAuthStateToken,
  verifySessionToken,
} from "@/server/auth";
import {
  clearWeatherCacheForTests,
  degreesToCompass,
  getWeatherTelemetry,
  wmoWeatherCodeToText,
} from "@/server/providers/weather";
import { buildContextDigest } from "@/lib/services/gemini";
import type { AirQualityReport, HouseholdProfile } from "@/types/contracts";

describe("Weather provider & telemetry caching", () => {
  const originalMapsKey = process.env.GOOGLE_MAPS_API_KEY;

  beforeEach(() => {
    delete process.env.GOOGLE_MAPS_API_KEY;
    clearWeatherCacheForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalMapsKey === undefined) {
      delete process.env.GOOGLE_MAPS_API_KEY;
    } else {
      process.env.GOOGLE_MAPS_API_KEY = originalMapsKey;
    }
  });

  it("maps azimuth degrees to 16-point wind compass and WMO weather codes cleanly", () => {
    expect(degreesToCompass(0)).toBe("N");
    expect(degreesToCompass(90)).toBe("E");
    expect(degreesToCompass(180)).toBe("S");
    expect(degreesToCompass(270)).toBe("W");
    expect(degreesToCompass(315)).toBe("NW");
    expect(degreesToCompass(-45)).toBe("NW");
    expect(degreesToCompass(360)).toBe("N");

    expect(wmoWeatherCodeToText(0)).toBe("Clear sky");
    expect(wmoWeatherCodeToText(45)).toContain("Fog");
    expect(wmoWeatherCodeToText(63)).toBe("Moderate rain");
  });

  it("fetches Google Weather API when GOOGLE_MAPS_API_KEY is configured and caches 15m TTL", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "AIzaSyMockGoogleWeatherKey123";

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("weather.googleapis.com/v1/currentConditions:lookup")) {
          return new Response(
            JSON.stringify({
              currentTime: "2026-11-26T10:00:00Z",
              weatherCondition: {
                description: { text: "Hazy sunshine", languageCode: "en" },
                type: "HAZE",
              },
              temperature: { degrees: 14.2, unit: "CELSIUS" },
              feelsLikeTemperature: { degrees: 13.6, unit: "CELSIUS" },
              relativeHumidity: 62,
              uvIndex: 4,
              precipitation: { probability: { percent: 10 } },
              airPressure: { meanSeaLevel: { value: 1016.4, unit: "HECTOPASCALS" } },
              wind: {
                speed: { value: 8.5, unit: "KILOMETERS_PER_HOUR" },
                direction: { degrees: 292, cardinal: "WNW" },
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("weather.googleapis.com/v1/forecast/hours:lookup")) {
          return new Response(
            JSON.stringify({
              forecastHours: [
                {
                  interval: { startTime: "2026-11-26T10:00:00Z" },
                  weatherCondition: { description: { text: "Hazy sunshine" } },
                  temperature: { degrees: 14.2 },
                  feelsLikeTemperature: { degrees: 13.6 },
                  relativeHumidity: 62,
                  uvIndex: 4,
                  precipitation: { probability: { percent: 10 } },
                  airPressure: { meanSeaLevel: { value: 1016.4 } },
                  wind: { speed: { value: 8.5 }, direction: { degrees: 292, cardinal: "WNW" } },
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        if (url.includes("weather.googleapis.com/v1/forecast/days:lookup")) {
          return new Response(
            JSON.stringify({
              forecastDays: [
                {
                  displayDate: { year: 2026, month: 11, day: 26 },
                  maxTemperature: { degrees: 22.4 },
                  minTemperature: { degrees: 10.1 },
                  feelsLikeMaxTemperature: { degrees: 21.8 },
                  feelsLikeMinTemperature: { degrees: 9.2 },
                  daytimeForecast: {
                    weatherCondition: { description: { text: "Hazy sunshine" } },
                    uvIndex: 5,
                    cloudCover: 22,
                    precipitation: { probability: { percent: 10 }, qpf: { quantity: 0 } },
                    wind: {
                      speed: { value: 11.2 },
                      gust: { value: 17.5 },
                      direction: { degrees: 295, cardinal: "WNW" },
                    },
                  },
                  sunEvents: {
                    sunriseTime: "2026-11-26T01:22:00Z",
                    sunsetTime: "2026-11-26T11:55:00Z",
                  },
                  moonEvents: {
                    moonPhase: "WAXING_GIBBOUS",
                    moonriseTimes: ["2026-11-26T08:15:00Z"],
                    moonsetTimes: ["2026-11-26T20:45:00Z"],
                  },
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response("Not Found", { status: 404 });
      });

    const first = await getWeatherTelemetry(28.6139, 77.209);
    expect(first.current.weatherSource).toBe("google-weather");
    expect(first.current.temperatureC).toBe(14.2);
    expect(first.current.feelsLikeC).toBe(13.6);
    expect(first.current.humidityPct).toBe(62);
    expect(first.current.windSpeedKmh).toBe(8.5);
    expect(first.current.windDirectionDeg).toBe(292);
    expect(first.current.windCompass).toBe("WNW");
    expect(first.current.pressureHpa).toBe(1016.4);
    expect(first.current.precipitationProbPct).toBe(10);
    expect(first.current.uvIndex).toBe(4);
    expect(first.current.uvIndexMax).toBe(5);
    expect(first.current.conditionText).toBe("Hazy sunshine");
    expect(first.current.indoorComfortLabel).toBe("Ideal");
    expect(first.daily?.[0]?.tempMaxC).toBe(22.4);
    expect(first.astronomy?.moonPhaseLabel).toBe("Waxing Gibbous");
    expect(first.astronomy?.moonriseIso).toBe("2026-11-26T08:15:00Z");
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    // Second call hits 15-min TTL cache
    const second = await getWeatherTelemetry(28.6139, 77.209);
    expect(second.current.weatherSource).toBe("google-weather");
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it("handles Google Weather fullDayForecast fallback (Japan/Korea) and non-fatal daily 404", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "AIzaSyMockGoogleWeatherKey123";
    clearWeatherCacheForTests();

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = typeof input === "string" ? input : input.toString();
        if (url.includes("currentConditions:lookup")) {
          return new Response(
            JSON.stringify({
              currentTime: "2026-11-26T10:00:00Z",
              weatherCondition: { type: "PARTLY_CLOUDY" },
              temperature: { degrees: 15.0 },
              relativeHumidity: 54,
              airPressure: { meanSeaLevel: { value: 1015 } },
              wind: { speed: { value: 9 }, direction: { degrees: 180 } },
            }),
            { status: 200 }
          );
        }
        if (url.includes("forecast/hours:lookup")) {
          return new Response(JSON.stringify({ forecastHours: [] }), { status: 200 });
        }
        if (url.includes("forecast/days:lookup")) {
          return new Response(
            JSON.stringify({
              forecastDays: [
                {
                  displayDate: { year: 2026, month: 11, day: 26 },
                  maxTemperature: { degrees: 17.0 },
                  minTemperature: { degrees: 8.5 },
                  fullDayForecast: {
                    weatherCondition: { description: { text: "Partly Cloudy" } },
                    uvIndex: 4,
                    cloudCover: 45,
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response("Not Found", { status: 404 });
      });

    const tokyo = await getWeatherTelemetry(35.6762, 139.6503);
    expect(tokyo.current.weatherSource).toBe("google-weather");
    expect(tokyo.daily?.[0]?.condition).toBe("Partly Cloudy");
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it("fetches zero-key Open-Meteo weather (single call) with pressure_msl preference and falls back deterministically", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            utc_offset_seconds: 0,
            hourly: {
              time: ["2026-11-26T10:00", "2026-11-26T11:00"],
              temperature_2m: [11.4, 12.8],
              apparent_temperature: [10.1, 11.7],
              relative_humidity_2m: [74, 68],
              wind_speed_10m: [6.4, 8.2],
              wind_direction_10m: [45, 50],
              surface_pressure: [1019.2, 1018.8],
              precipitation_probability: [15, 10],
              uv_index: [2.1, 3.4],
              weather_code: [45, 2],
              boundary_layer_height: [220, 410],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );

    const openMeteo = await getWeatherTelemetry(51.5074, -0.1278);
    expect(openMeteo.current.weatherSource).toBe("open-meteo");
    expect(openMeteo.current.temperatureC).toBe(11.4);
    expect(openMeteo.current.feelsLikeC).toBe(10.1);
    expect(openMeteo.current.humidityPct).toBe(74);
    expect(openMeteo.current.windCompass).toBe("NE");
    expect(openMeteo.current.pressureHpa).toBe(1019.2);
    expect(openMeteo.current.pressureTendency).toBe("steady");
    expect(openMeteo.current.precipitationProbPct).toBe(15);
    expect(openMeteo.current.uvIndex).toBe(2.1);
    expect(openMeteo.current.conditionText).toContain("Fog");
    expect(openMeteo.hourly[0]?.boundaryLayerHeightM).toBe(220);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Rich Open-Meteo payload with pressure_msl, minutely_15, daily, shortwave_radiation
    fetchSpy.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          utc_offset_seconds: 0,
          minutely_15: {
            time: [
              "2026-11-26T10:00",
              "2026-11-26T10:15",
              "2026-11-26T10:30",
              "2026-11-26T10:45",
            ],
            precipitation: [0, 0.2, 0.6, 0],
            weather_code: [2, 61, 61, 2],
          },
          hourly: {
            time: [
              "2026-11-26T00:00",
              "2026-11-26T01:00",
              "2026-11-26T02:00",
              "2026-11-26T03:00",
            ],
            temperature_2m: [10, 11, 12, 14],
            apparent_temperature: [9, 10, 11.5, 13.5],
            relative_humidity_2m: [70, 68, 62, 55],
            dew_point_2m: [4.8, 5.3, 4.9, 5.1],
            wind_speed_10m: [5, 6, 8, 10],
            wind_gusts_10m: [9, 10, 13, 16],
            wind_direction_10m: [300, 305, 310, 315],
            pressure_msl: [1014.0, 1014.5, 1015.0, 1016.2],
            surface_pressure: [992.0, 992.2, 992.5, 993.0],
            precipitation_probability: [10, 10, 15, 20],
            precipitation: [0, 0, 0, 0],
            uv_index: [0, 0, 1, 3],
            weather_code: [1, 1, 2, 1],
            cloud_cover: [20, 25, 35, 30],
            cloud_cover_low: [15, 20, 25, 20],
            cloud_cover_mid: [5, 5, 10, 10],
            visibility: [9000, 9500, 11000, 14000],
            is_day: [0, 0, 1, 1],
            shortwave_radiation: [0, 0, 200, 500],
            cape: [50, 50, 80, 100],
            boundary_layer_height: [180, 200, 340, 580],
          },
          daily: {
            time: ["2026-11-26"],
            weather_code: [1],
            temperature_2m_max: [19.4],
            temperature_2m_min: [7.8],
            apparent_temperature_max: [18.5],
            apparent_temperature_min: [6.4],
            sunrise: ["2026-11-26T06:45"],
            sunset: ["2026-11-26T17:20"],
            daylight_duration: [38100],
            sunshine_duration: [28000],
            uv_index_max: [4.6],
            precipitation_sum: [0.8],
            precipitation_probability_max: [20],
            wind_speed_10m_max: [14],
            wind_gusts_10m_max: [22],
            wind_direction_10m_dominant: [310],
            moonrise: ["2026-11-26T19:10"],
            moonset: ["2026-11-26T07:35"],
            moon_phase: [0.5],
          },
        }),
        { status: 200 }
      )
    );
    const rich = await getWeatherTelemetry(40.71, -74.0);
    expect(rich.current.pressureHpa).toBe(1014.0);
    expect(rich.current.pressureTendency).toBe("steady");
    expect(rich.current.dewPointC).toBe(4.8);
    expect(rich.current.windGustsKmh).toBe(9);
    expect(rich.current.visibilityKm).toBe(9);
    expect(rich.current.cloudCeilingM).toBe(650);
    expect(rich.minuteCast?.length).toBe(4);
    expect(rich.astronomy?.moonPhaseLabel).toBe("Full Moon");
    expect(rich.astronomy?.moonIlluminationPct).toBe(100);
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Offline fallback test at fresh coordinate
    fetchSpy.mockRejectedValueOnce(new Error("Offline"));
    const offline = await getWeatherTelemetry(28.61, 77.21);
    expect(offline.current.weatherSource).toBe("deterministic-fallback");
    expect(offline.hourly.length).toBe(24);
    expect(offline.daily?.length).toBe(10);
    expect(offline.minuteCast?.length).toBe(8);
    expect(offline.astronomy?.moonPhaseLabel.length).toBeGreaterThan(2);
  });

  it("enriches Gemini buildContextDigest safely without altering Weather substring or emitting Coordinates", () => {
    const profile: HouseholdProfile = {
      id: "p1",
      city: "New Delhi",
      country: "India",
      lat: 28.6139,
      lon: 77.209,
      homeType: "apartment",
      ventilationType: "natural_windows",
      hasHepaPurifier: false,
      hasCorsiRosenthal: true,
      stoveType: "lpg_gas",
      hasExhaustHood: true,
      commuteMode: "car_petrol_diesel",
      commuteKmDaily: 12,
      usesIncense: false,
      usesCandles: false,
      aqiStandard: "INDIA_CPCB",
      members: [
        {
          id: "m1",
          name: "Aarav",
          ageYears: 8,
          sensitivity: "infant_child",
          outdoorHoursDaily: 1,
        },
      ],
      createdAtIso: "2026-01-01T00:00:00.000Z",
      updatedAtIso: "2026-01-01T00:00:00.000Z",
    };
    const report: AirQualityReport = {
      city: "New Delhi",
      country: "India",
      lat: 28.6139,
      lon: 77.209,
      observedAtIso: "2026-11-27T08:00:00.000Z",
      source: "open-meteo",
      standard: "INDIA_CPCB",
      aqi: 340,
      usEpaAqi: 230,
      indiaCpcbAqi: 340,
      category: "Very Poor",
      dominantPollutant: "pm25",
      pollutants: { pm25: 165, pm10: 260, no2: 68, o3: 32, so2: 18, co: 1200 },
      weather: {
        temperatureC: 9.5,
        feelsLikeC: 8.9,
        feelsLikeShadeC: 8.1,
        dewPointC: 5.2,
        pressureTendency: "falling",
        visibilityKm: 1.4,
        humidityPct: 78,
        windSpeedKmh: 3.2,
        windDirectionDeg: 315,
        windCompass: "NW",
        pressureHpa: 1018,
        precipitationProbPct: 5,
        uvIndex: 1.1,
        conditionText: "Winter haze",
        weatherSource: "open-meteo",
      },
      inversionRisk: "severe",
      inversionReason: "Shallow boundary layer.",
      bestVentilationWindow: "13:00-15:00",
      healthAdvisory: "Stay indoors.",
      hourlyForecast: [],
      allergyHealth: [
        {
          key: "asthma",
          label: "Asthma & Airway",
          category: "respiratory",
          tier: "Very High",
          score: 84,
          reason: "High PM2.5",
        },
        {
          key: "dust_dander",
          label: "Dust & Dander",
          category: "allergen",
          tier: "High",
          score: 68,
          reason: "High PM10",
        },
      ],
    };

    const digest = buildContextDigest(profile, report);
    expect(digest).toContain("Weather: Temp=9.5C (feels 8.9C), Humidity=78%, Wind=3.2 km/h NW");
    expect(digest).toContain("Shade=8.1C");
    expect(digest).toContain("DewPoint=5.2C");
    expect(digest).toContain("Pressure=falling");
    expect(digest).toContain("Visibility=1.4km");
    expect(digest).toContain("Asthma & Airway=Very High");
    expect(digest).toContain("Dust & Dander=High");
    expect(digest).not.toContain("Coordinates");
  });
});

describe("Auth HMAC session, PKCE, and safe redirect validation", () => {
  const originalAuthSecret = process.env.AUTH_SECRET;

  beforeEach(() => {
    process.env.AUTH_SECRET = "test-hmac-secret-at-least-32-chars-long";
  });

  afterEach(() => {
    if (originalAuthSecret === undefined) {
      delete process.env.AUTH_SECRET;
    } else {
      process.env.AUTH_SECRET = originalAuthSecret;
    }
    vi.restoreAllMocks();
  });

  it("signs and verifies HMAC-SHA256 session cookies and rejects tampering or expiry", () => {
    const token = createSessionToken("user-123", "demo");
    const verified = verifySessionToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.sub).toBe("user-123");
    expect(verified?.provider).toBe("demo");

    // Tampered payload
    const [payloadB64, sig] = token.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ sub: "admin", provider: "google", iat: 1, exp: 9999999999 }),
      "utf8"
    ).toString("base64url");
    expect(verifySessionToken(`${tamperedPayload}.${sig}`)).toBeNull();

    // Tampered signature
    expect(verifySessionToken(`${payloadB64}.invalidSig`)).toBeNull();
    expect(verifySessionToken("malformed")).toBeNull();
    expect(verifySessionToken(null)).toBeNull();

    // Expired token
    const nowSpy = vi.spyOn(Date, "now");
    nowSpy.mockReturnValue(1_700_000_000_000);
    const shortToken = createSessionToken("user-exp", "google");
    nowSpy.mockReturnValue(1_700_000_000_000 + 8 * 24 * 60 * 60 * 1000);
    expect(verifySessionToken(shortToken)).toBeNull();
  });

  it("seals OAuth CSRF state + PKCE verifier and generates RFC 7636 S256 challenges", () => {
    const pkce = generatePkcePair();
    expect(pkce.codeVerifier.length).toBeGreaterThanOrEqual(43);
    expect(pkce.codeChallenge.length).toBeGreaterThanOrEqual(43);
    expect(pkce.codeChallengeMethod).toBe("S256");
    expect(pkce.codeChallenge).not.toBe(pkce.codeVerifier);

    const stateToken = createOAuthStateToken({
      state: "csrf-state-xyz",
      codeVerifier: pkce.codeVerifier,
      redirectTo: "/dashboard",
    });
    const decoded = verifyOAuthStateToken(stateToken);
    expect(decoded?.state).toBe("csrf-state-xyz");
    expect(decoded?.codeVerifier).toBe(pkce.codeVerifier);
    expect(decoded?.redirectTo).toBe("/dashboard");

    // Tampering fails verification
    expect(verifyOAuthStateToken(`${stateToken}x`)).toBeNull();
  });

  it("blocks open redirects and detects HTTPS forwarding headers accurately", () => {
    expect(sanitizeRedirectPath("/dashboard")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/dashboard?city=London")).toBe(
      "/dashboard?city=London"
    );
    expect(sanitizeRedirectPath("https://evil.example/phish")).toBe("/dashboard");
    expect(sanitizeRedirectPath("//evil.example")).toBe("/dashboard");
    expect(sanitizeRedirectPath("/\\evil.example")).toBe("/dashboard");
    expect(sanitizeRedirectPath("javascript:alert(1)")).toBe("/dashboard");
    expect(sanitizeRedirectPath("")).toBe("/dashboard");

    expect(
      isHttpsRequest(
        new Request("http://127.0.0.1:3099/api/auth/demo", {
          headers: { "x-forwarded-proto": "https" },
        })
      )
    ).toBe(true);
    expect(isHttpsRequest(new Request("http://127.0.0.1:3099/api/auth/demo"))).toBe(
      false
    );
    expect(typeof clearOAuthStateCookie).toBe("function");
  });
});
