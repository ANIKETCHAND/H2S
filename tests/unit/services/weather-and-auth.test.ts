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
    expect(first.current.conditionText).toBe("Hazy sunshine");
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Second call hits 15-min TTL cache
    const second = await getWeatherTelemetry(28.6139, 77.209);
    expect(second.current.weatherSource).toBe("google-weather");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("fetches zero-key Open-Meteo weather and falls back deterministically when offline", async () => {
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
    expect(openMeteo.current.precipitationProbPct).toBe(15);
    expect(openMeteo.current.uvIndex).toBe(2.1);
    expect(openMeteo.current.conditionText).toContain("Fog");
    expect(openMeteo.hourly[0]?.boundaryLayerHeightM).toBe(220);
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    // Offline fallback test at fresh coordinate
    fetchSpy.mockRejectedValueOnce(new Error("Offline"));
    const offline = await getWeatherTelemetry(28.61, 77.21);
    expect(offline.current.weatherSource).toBe("deterministic-fallback");
    expect(offline.hourly.length).toBe(24);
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
