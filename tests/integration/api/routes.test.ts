import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getAirQuality } from "@/app/api/air-quality/route";
import { POST as postAuthDemo } from "@/app/api/auth/demo/route";
import { POST as postAuthLogout } from "@/app/api/auth/logout/route";
import { GET as getAuthSession } from "@/app/api/auth/session/route";
import { POST as postChat } from "@/app/api/chat/route";
import { GET as getHealth } from "@/app/api/health/route";
import { POST as postImpactSimulate } from "@/app/api/impact/simulate/route";
import {
  DELETE as deleteLogs,
  GET as getLogs,
  POST as postLogs,
} from "@/app/api/logs/route";
import {
  DELETE as deleteProfileById,
  GET as getProfileByIdRoute,
  PATCH as patchProfileById,
} from "@/app/api/profiles/[id]/route";
import {
  GET as getProfiles,
  POST as postProfiles,
} from "@/app/api/profiles/route";
import {
  GET as getRoutine,
  POST as postRoutineGenerate,
} from "@/app/api/routines/generate/route";
import * as dbClient from "@/db/client";
import { resetDbClientForTests } from "@/db/client";
import { clearAirQualityCachesForTests } from "@/lib/services/air-quality";
import {
  chatRateLimiter,
  lookupRateLimiter,
  mutationRateLimiter,
  planGenerationRateLimiter,
  resetRateLimitersForTests,
} from "@/server/security";

function buildHourlyOpenMeteoMock() {
  const now = new Date();
  const baseDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0)
  );
  const times: string[] = [];
  const pm25: number[] = [];
  const pm10: number[] = [];
  const no2: number[] = [];
  const o3: number[] = [];
  const so2: number[] = [];
  const co: number[] = [];
  const temp: number[] = [];
  const apparentTemp: number[] = [];
  const humidity: number[] = [];
  const wind: number[] = [];
  const windDir: number[] = [];
  const pressure: number[] = [];
  const precipProb: number[] = [];
  const uvIndex: number[] = [];
  const weatherCode: number[] = [];
  const blh: number[] = [];

  for (let h = 0; h < 48; h += 1) {
    const dt = new Date(baseDate.getTime() + h * 3600_000);
    times.push(dt.toISOString().slice(0, 16));
    const hourOfDay = dt.getUTCHours();
    const isAfternoon = hourOfDay >= 12 && hourOfDay <= 15;
    pm25.push(isAfternoon ? 45 : 152);
    pm10.push(isAfternoon ? 80 : 240);
    no2.push(isAfternoon ? 28 : 68);
    o3.push(isAfternoon ? 55 : 22);
    so2.push(14);
    co.push(isAfternoon ? 750 : 1850);
    temp.push(isAfternoon ? 19.5 : 8.5);
    apparentTemp.push(isAfternoon ? 18.7 : 7.6);
    humidity.push(isAfternoon ? 44 : 78);
    wind.push(isAfternoon ? 14.0 : 3.2);
    windDir.push(isAfternoon ? 290 : 315);
    pressure.push(1018.5);
    precipProb.push(5);
    uvIndex.push(isAfternoon ? 5.1 : 0.3);
    weatherCode.push(isAfternoon ? 1 : 45);
    blh.push(isAfternoon ? 820 : 140);
  }

  return {
    aqPayload: {
      utc_offset_seconds: 0,
      hourly: {
        time: times,
        pm2_5: pm25,
        pm10,
        nitrogen_dioxide: no2,
        ozone: o3,
        sulphur_dioxide: so2,
        carbon_monoxide: co,
      },
    },
    weatherPayload: {
      utc_offset_seconds: 0,
      hourly: {
        time: times,
        temperature_2m: temp,
        apparent_temperature: apparentTemp,
        relative_humidity_2m: humidity,
        wind_speed_10m: wind,
        wind_direction_10m: windDir,
        surface_pressure: pressure,
        precipitation_probability: precipProb,
        uv_index: uvIndex,
        weather_code: weatherCode,
        boundary_layer_height: blh,
      },
    },
  };
}

function installFetchMock() {
  const { aqPayload, weatherPayload } = buildHourlyOpenMeteoMock();

  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input.toString();

    if (url.includes("geocoding-api.open-meteo.com")) {
      if (url.includes("InvalidCityNotReal")) {
        return new Response(JSON.stringify({ generationtime_ms: 0.4 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("London")) {
        return new Response(
          JSON.stringify({
            results: [
              {
                name: "London",
                country: "United Kingdom",
                latitude: 51.5074,
                longitude: -0.1278,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          results: [
            {
              name: "New Delhi",
              country: "India",
              latitude: 28.6139,
              longitude: 77.209,
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (url.includes("air-quality-api.open-meteo.com")) {
      return new Response(JSON.stringify(aqPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (url.includes("api.open-meteo.com/v1/forecast")) {
      return new Response(JSON.stringify(weatherPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    return new Response("Not Found", { status: 404 });
  });
}

describe("VayuGuard API Integration Suite (:memory: DB)", () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  const originalMapsKey = process.env.GOOGLE_MAPS_API_KEY;
  const originalAuthSecret = process.env.AUTH_SECRET;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_MAPS_API_KEY;
    process.env.AUTH_SECRET = "integration-test-auth-secret-key-32-chars";
    resetDbClientForTests(":memory:");
    clearAirQualityCachesForTests();
    resetRateLimitersForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
    if (originalMapsKey === undefined) {
      delete process.env.GOOGLE_MAPS_API_KEY;
    } else {
      process.env.GOOGLE_MAPS_API_KEY = originalMapsKey;
    }
    if (originalAuthSecret === undefined) {
      delete process.env.AUTH_SECRET;
    } else {
      process.env.AUTH_SECRET = originalAuthSecret;
    }
  });

  it("GET /api/health returns database ok, X-Request-Id, and capability flags", async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Request-Id")).toBeTruthy();
    const body = (await res.json()) as {
      ok: boolean;
      database: boolean;
      aiConfigured: boolean;
      timestampIso: string;
    };
    expect(body.ok).toBe(true);
    expect(body.database).toBe(true);
    expect(body.aiConfigured).toBe(false);
    expect(body.timestampIso.length).toBeGreaterThan(10);
  });

  it("handles full household profile CRUD + 400/404 validation", async () => {
    const listRes = await getProfiles();
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      profiles: Array<{ id: string; city: string }>;
    };
    expect(listBody.profiles.length).toBe(2);
    expect(listBody.profiles.map((p) => p.city)).toEqual([
      "New Delhi",
      "Bengaluru",
    ]);

    // Create new profile
    const createRes = await postProfiles(
      new Request("http://localhost/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          city: "Salt Lake City",
          country: "United States",
          lat: 40.7608,
          lon: -111.891,
          homeType: "independent_house",
          ventilationType: "central_hvac_filtered",
          hasHepaPurifier: true,
          hasCorsiRosenthal: false,
          stoveType: "piped_natural_gas",
          hasExhaustHood: true,
          commuteMode: "car_ev",
          commuteKmDaily: 16,
          usesIncense: false,
          usesCandles: true,
          members: [
            {
              name: "Maya",
              ageYears: 5,
              sensitivity: "infant_child",
              outdoorHoursDaily: 1,
            },
          ],
          aqiStandard: "US_EPA",
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      profile: { id: string; city: string };
    };
    const newId = createdBody.profile.id;

    // Get by ID
    const getOneRes = await getProfileByIdRoute(
      new Request(`http://localhost/api/profiles/${newId}`),
      { params: Promise.resolve({ id: newId }) }
    );
    expect(getOneRes.status).toBe(200);

    // Patch by ID
    const patchRes = await patchProfileById(
      new Request(`http://localhost/api/profiles/${newId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usesCandles: false, hasCorsiRosenthal: true }),
      }),
      { params: Promise.resolve({ id: newId }) }
    );
    expect(patchRes.status).toBe(200);
    const patchedBody = (await patchRes.json()) as {
      profile: { usesCandles: boolean; hasCorsiRosenthal: boolean };
    };
    expect(patchedBody.profile.usesCandles).toBe(false);
    expect(patchedBody.profile.hasCorsiRosenthal).toBe(true);

    // Delete by ID
    const delRes = await deleteProfileById(
      new Request(`http://localhost/api/profiles/${newId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: newId }) }
    );
    expect(delRes.status).toBe(200);

    // Missing ID -> 404
    const missingRes = await getProfileByIdRoute(
      new Request(`http://localhost/api/profiles/${newId}`),
      { params: Promise.resolve({ id: newId }) }
    );
    expect(missingRes.status).toBe(404);

    // Invalid POST body -> 400
    const badRes = await postProfiles(
      new Request("http://localhost/api/profiles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ city: "" }),
      })
    );
    expect(badRes.status).toBe(400);
  });

  it("GET /api/air-quality fetches Open-Meteo, caches by lat/lon, and handles 400/404 + offline fallback", async () => {
    const fetchSpy = installFetchMock();

    const firstRes = await getAirQuality(
      new NextRequest(
        "http://localhost/api/air-quality?city=New+Delhi&standard=INDIA_CPCB"
      )
    );
    expect(firstRes.status).toBe(200);
    const report1 = (await firstRes.json()) as {
      city: string;
      source: string;
      standard: string;
      aqi: number;
      weather: {
        weatherSource: string;
        windCompass: string;
        humidityPct: number;
        conditionText: string;
      };
      hourlyForecast: unknown[];
    };
    expect(report1.city).toBe("New Delhi");
    expect(report1.source).toBe("open-meteo");
    expect(report1.standard).toBe("INDIA_CPCB");
    expect(report1.aqi).toBeGreaterThan(0);
    expect(report1.weather.weatherSource).toBe("open-meteo");
    expect(report1.weather.windCompass.length).toBeGreaterThanOrEqual(1);
    expect(report1.weather.humidityPct).toBeGreaterThanOrEqual(0);
    expect(report1.weather.conditionText.length).toBeGreaterThan(0);
    expect(report1.hourlyForecast.length).toBe(24);
    expect(fetchSpy).toHaveBeenCalledTimes(3); // geocode + AQ + weather

    // Second call with US_EPA hits both geocode and telemetry cache (0 new fetch calls)
    const secondRes = await getAirQuality(
      new NextRequest(
        "http://localhost/api/air-quality?city=New+Delhi&standard=US_EPA"
      )
    );
    expect(secondRes.status).toBe(200);
    const report2 = (await secondRes.json()) as { standard: string };
    expect(report2.standard).toBe("US_EPA");
    expect(fetchSpy).toHaveBeenCalledTimes(3);

    // Unknown city -> 404
    const notFoundRes = await getAirQuality(
      new NextRequest(
        "http://localhost/api/air-quality?city=InvalidCityNotReal"
      )
    );
    expect(notFoundRes.status).toBe(404);

    // Missing query -> 400
    const badQueryRes = await getAirQuality(
      new NextRequest("http://localhost/api/air-quality")
    );
    expect(badQueryRes.status).toBe(400);

    // Upstream network failure -> deterministic-fallback
    fetchSpy.mockRejectedValue(new Error("Network offline"));
    const fallbackRes = await getAirQuality(
      new NextRequest(
        "http://localhost/api/air-quality?lat=40.76&lon=-111.89&city=Salt+Lake+City"
      )
    );
    expect(fallbackRes.status).toBe(200);
    const fallbackReport = (await fallbackRes.json()) as { source: string };
    expect(fallbackReport.source).toBe("deterministic-fallback");
  });

  it("uses Google Maps + Google Air Quality when GOOGLE_MAPS_API_KEY is configured", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "AIzaSyMockMapsKey123456";
    clearAirQualityCachesForTests();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("maps.googleapis.com/maps/api/geocode")) {
        return new Response(
          JSON.stringify({
            status: "OK",
            results: [
              {
                geometry: { location: { lat: 51.5074, lng: -0.1278 } },
                address_components: [
                  { long_name: "London", types: ["locality"] },
                  { long_name: "United Kingdom", types: ["country"] },
                ],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("airquality.googleapis.com/v1/currentConditions")) {
        return new Response(
          JSON.stringify({
            dateTime: "2026-01-15T10:00:00Z",
            pollutants: [
              { code: "pm25", concentration: { value: 28, units: "MICROGRAMS_PER_CUBIC_METER" } },
              { code: "pm10", concentration: { value: 44, units: "MICROGRAMS_PER_CUBIC_METER" } },
              { code: "no2", concentration: { value: 22, units: "PARTS_PER_BILLION" } },
              { code: "o3", concentration: { value: 30, units: "PARTS_PER_BILLION" } },
              { code: "co", concentration: { value: 0.6, units: "PARTS_PER_MILLION" } },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("airquality.googleapis.com/v1/forecast")) {
        return new Response(
          JSON.stringify({
            hourlyForecasts: [
              {
                dateTime: "2026-01-15T10:00:00Z",
                pollutants: [
                  { code: "pm25", concentration: { value: 28, units: "MICROGRAMS_PER_CUBIC_METER" } },
                ],
              },
              {
                dateTime: "2026-01-15T11:00:00Z",
                pollutants: [
                  { code: "pm25", concentration: { value: 22, units: "MICROGRAMS_PER_CUBIC_METER" } },
                ],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("api.open-meteo.com/v1/forecast")) {
        return new Response(
          JSON.stringify({
            hourly: {
              time: ["2026-01-15T10:00", "2026-01-15T11:00"],
              temperature_2m: [7.5, 8.2],
              wind_speed_10m: [11.0, 12.5],
              boundary_layer_height: [520, 610],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const res = await getAirQuality(
      new NextRequest("http://localhost/api/air-quality?city=London&standard=US_EPA")
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      city: string;
      country: string;
      source: string;
      pollutants: { pm25: number };
    };
    expect(body.city).toBe("London");
    expect(body.country).toBe("United Kingdom");
    expect(body.source).toBe("google-air-quality");
    expect(body.pollutants.pm25).toBe(28);
  });

  it("generates and persists smog plans, runs impact simulator, logs actions, and persists chat turns", async () => {
    installFetchMock();

    // 1. Generate routine plan for seeded Delhi profile (passing city + lat/lon like frontend)
    const genRes = await postRoutineGenerate(
      new Request("http://localhost/api/routines/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: "profile-delhi-mehta",
          standard: "INDIA_CPCB",
          city: "New Delhi",
          lat: 28.6139,
          lon: 77.209,
        }),
      })
    );
    expect(genRes.status).toBe(200);
    const genBody = (await genRes.json()) as {
      plan: {
        id: string;
        profileId: string;
        city: string;
        routineSteps: unknown[];
        telemetry: { aiMode: string; schemaEnforced: boolean; contextDigest: string };
      };
      airQuality: { city: string; country: string };
    };
    expect(genBody.plan.profileId).toBe("profile-delhi-mehta");
    expect(genBody.plan.city).toBe("New Delhi");
    expect(genBody.airQuality.city).toBe("New Delhi");
    expect(genBody.airQuality.country).toBe("India");
    expect(genBody.plan.telemetry.contextDigest).toContain("New Delhi, India");
    expect(genBody.plan.telemetry.contextDigest).not.toContain("Coordinates");
    expect(genBody.plan.routineSteps.length).toBeGreaterThanOrEqual(3);
    expect(genBody.plan.telemetry.aiMode).toBe("deterministic-fallback");
    expect(genBody.plan.telemetry.schemaEnforced).toBe(true);

    // 2. Simulate Direct Impact
    const profilesRes = await getProfiles();
    const profilesData = (await profilesRes.json()) as {
      profiles: Array<Record<string, unknown>>;
    };
    const delhiProfile = profilesData.profiles[0];

    const simRes = await postImpactSimulate(
      new Request("http://localhost/api/impact/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: delhiProfile,
          ambientPm25: 160,
          maskType: "n95_kn95",
          enableHepaPurifier: true,
          enableCorsiRosenthal: true,
          sealWindowsDuringPeak: true,
          useExhaustHoodWhenCooking: true,
          eliminateIncenseAndCandles: true,
          shiftCommuteToTransitOrEv: true,
          switchToInductionCooking: true,
          commuteDaysPerWeek: 5,
        }),
      })
    );
    expect(simRes.status).toBe(200);
    const simBody = (await simRes.json()) as {
      indoorReductionPct: number;
      impact: { pm25DoseSavedUg: number; co2eSavedKg: number };
    };
    expect(simBody.indoorReductionPct).toBeGreaterThan(50);
    expect(simBody.impact.pm25DoseSavedUg).toBeGreaterThan(0);
    expect(simBody.impact.co2eSavedKg).toBeGreaterThan(0);

    // 3. Action logs GET -> POST -> DELETE
    const initialLogsRes = await getLogs();
    expect(initialLogsRes.status).toBe(200);
    const initialLogs = (await initialLogsRes.json()) as {
      summary: { totalActionsLogged: number };
    };
    expect(initialLogs.summary.totalActionsLogged).toBe(4);

    const postLogRes = await postLogs(
      new Request("http://localhost/api/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: "profile-delhi-mehta",
          actionKey: "hepa-bedroom",
          title: "Turned on HEPA purifier for Kamla's bedroom",
          category: "filtration",
          pm25DoseSavedUg: 320,
          co2eSavedKg: 0.5,
          pm25EmittedSavedMg: 100,
        }),
      })
    );
    expect(postLogRes.status).toBe(201);
    const createdLogBody = (await postLogRes.json()) as {
      log: { id: string };
      summary: { totalActionsLogged: number };
    };
    expect(createdLogBody.summary.totalActionsLogged).toBe(5);

    const delLogRes = await deleteLogs(
      new NextRequest(
        `http://localhost/api/logs?id=${encodeURIComponent(createdLogBody.log.id)}`,
        { method: "DELETE" }
      )
    );
    expect(delLogRes.status).toBe(200);
    const delLogBody = (await delLogRes.json()) as {
      deletedId: string;
      summary: { totalActionsLogged: number };
    };
    expect(delLogBody.deletedId).toBe(createdLogBody.log.id);
    expect(delLogBody.summary.totalActionsLogged).toBe(4);

    // 4. Chat turn & GET routine + history retrieval
    const chatRes = await postChat(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: "profile-delhi-mehta",
          message: "When should we open our windows today?",
          aqiStandard: "INDIA_CPCB",
        }),
      })
    );
    expect(chatRes.status).toBe(200);
    const chatBody = (await chatRes.json()) as {
      userMessage: { content: string };
      assistantMessage: { content: string; aiMode: string };
      suggestedFollowUps: string[];
    };
    expect(chatBody.assistantMessage.aiMode).toBe("deterministic-fallback");
    expect(chatBody.suggestedFollowUps.length).toBeGreaterThanOrEqual(1);

    const historyRes = await getRoutine(
      new NextRequest(
        "http://localhost/api/routines/generate?profileId=profile-delhi-mehta"
      )
    );
    expect(historyRes.status).toBe(200);
    const historyBody = (await historyRes.json()) as {
      plan: { id: string } | null;
      history: Array<{ role: string }>;
    };
    expect(historyBody.plan?.id).toBe(genBody.plan.id);
    expect(historyBody.history.map((m) => m.role)).toEqual(["user", "assistant"]);

    // 5. Chat empty validation -> 400
    const badChatRes = await postChat(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: "profile-delhi-mehta",
          message: "   ",
        }),
      })
    );
    expect(badChatRes.status).toBe(400);

    // 6. Rate limiter 429 check on /api/chat
    for (let i = 0; i < 40; i += 1) {
      chatRateLimiter.check("198.51.100.7");
    }
    const throttledRes = await postChat(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.7",
        },
        body: JSON.stringify({
          profileId: "profile-delhi-mehta",
          message: "Check rate limit",
        }),
      })
    );
    expect(throttledRes.status).toBe(429);
    expect(Number(throttledRes.headers.get("Retry-After"))).toBeGreaterThanOrEqual(1);
  });

  it("handles auth session, demo sign-in validation, tamper rejection, and logout cleanly", async () => {
    // 1. Unauthenticated session state
    const initSessionRes = await getAuthSession(
      new Request("http://localhost/api/auth/session")
    );
    expect(initSessionRes.status).toBe(200);
    const initSession = (await initSessionRes.json()) as {
      authenticated: boolean;
      user: unknown;
    };
    expect(initSession).toEqual({
      authenticated: false,
      user: null,
    });

    // 2. Demo sign-in validation + HttpOnly cookie persistence + tamper rejection + logout
    const badDemoRes = await postAuthDemo(
      new Request("http://localhost/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "A" }),
      })
    );
    expect(badDemoRes.status).toBe(400);

    const demoRes = await postAuthDemo(
      new Request("http://localhost/api/auth/demo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "Mehta Household",
          email: "mehta@example.com",
        }),
      })
    );
    expect(demoRes.status).toBe(200);
    const demoSetCookie = demoRes.headers.get("set-cookie") ?? "";
    expect(demoSetCookie).toContain("vayuguard_session=");
    expect(demoSetCookie.toLowerCase()).toContain("httponly");
    expect(demoSetCookie.toLowerCase()).toContain("samesite=lax");

    const demoCookiePair = demoSetCookie.split(";")[0] ?? "";
    const authedSessionRes = await getAuthSession(
      new Request("http://localhost/api/auth/session", {
        headers: { Cookie: demoCookiePair },
      })
    );
    expect(authedSessionRes.status).toBe(200);
    const authedSession = (await authedSessionRes.json()) as {
      authenticated: boolean;
      user: { name: string; email: string; provider: string } | null;
    };
    expect(authedSession.authenticated).toBe(true);
    expect(authedSession.user?.name).toBe("Mehta Household");
    expect(authedSession.user?.email).toBe("mehta@example.com");
    expect(authedSession.user?.provider).toBe("demo");

    // Tampered session cookie must not authenticate
    const tamperedRes = await getAuthSession(
      new Request("http://localhost/api/auth/session", {
        headers: { Cookie: `${demoCookiePair}tampered` },
      })
    );
    const tamperedSession = (await tamperedRes.json()) as { authenticated: boolean };
    expect(tamperedSession.authenticated).toBe(false);

    // Logout clears session cookie
    const logoutRes = await postAuthLogout(
      new Request("http://localhost/api/auth/logout", { method: "POST" })
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("set-cookie") ?? "").toContain("Max-Age=0");
  });

  it("enriches Google Air Quality with Google Weather API when GOOGLE_MAPS_API_KEY is configured", async () => {
    process.env.GOOGLE_MAPS_API_KEY = "AIzaSyMockFullGoogleSuiteKey";
    clearAirQualityCachesForTests();

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("maps.googleapis.com/maps/api/geocode")) {
        return new Response(
          JSON.stringify({
            status: "OK",
            results: [
              {
                geometry: { location: { lat: 28.6139, lng: 77.209 } },
                address_components: [
                  { long_name: "New Delhi", types: ["locality"] },
                  { long_name: "India", types: ["country"] },
                ],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("airquality.googleapis.com/v1/currentConditions")) {
        return new Response(
          JSON.stringify({
            dateTime: "2026-11-26T08:00:00Z",
            pollutants: [
              { code: "pm25", concentration: { value: 145, units: "MICROGRAMS_PER_CUBIC_METER" } },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("airquality.googleapis.com/v1/forecast")) {
        return new Response(
          JSON.stringify({
            hourlyForecasts: [
              {
                dateTime: "2026-11-26T08:00:00Z",
                pollutants: [
                  { code: "pm25", concentration: { value: 145, units: "MICROGRAMS_PER_CUBIC_METER" } },
                ],
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("weather.googleapis.com/v1/currentConditions:lookup")) {
        return new Response(
          JSON.stringify({
            currentTime: "2026-11-26T08:00:00Z",
            weatherCondition: { description: { text: "Dense winter haze" } },
            temperature: { degrees: 11.2 },
            feelsLikeTemperature: { degrees: 10.4 },
            relativeHumidity: 81,
            uvIndex: 2,
            precipitation: { probability: { percent: 0 } },
            airPressure: { meanSeaLevel: { value: 1019.0 } },
            wind: { speed: { value: 4.1 }, direction: { degrees: 320, cardinal: "NW" } },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (url.includes("weather.googleapis.com/v1/forecast/hours:lookup")) {
        return new Response(
          JSON.stringify({
            forecastHours: [
              {
                interval: { startTime: "2026-11-26T08:00:00Z" },
                weatherCondition: { description: { text: "Dense winter haze" } },
                temperature: { degrees: 11.2 },
                feelsLikeTemperature: { degrees: 10.4 },
                relativeHumidity: 81,
                uvIndex: 2,
                precipitation: { probability: { percent: 0 } },
                airPressure: { meanSeaLevel: { value: 1019.0 } },
                wind: { speed: { value: 4.1 }, direction: { degrees: 320, cardinal: "NW" } },
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const aqRes = await getAirQuality(
      new NextRequest("http://localhost/api/air-quality?city=New+Delhi&standard=INDIA_CPCB")
    );
    expect(aqRes.status).toBe(200);
    const aqBody = (await aqRes.json()) as {
      source: string;
      weather: { weatherSource: string; conditionText: string; windCompass: string; humidityPct: number };
    };
    expect(aqBody.source).toBe("google-air-quality");
    expect(aqBody.weather.weatherSource).toBe("google-weather");
    expect(aqBody.weather.conditionText).toBe("Dense winter haze");
    expect(aqBody.weather.windCompass).toBe("NW");
    expect(aqBody.weather.humidityPct).toBe(81);
  });

  it("enriches /api/air-quality with 5-day forecast, 5-day AQ peaks, MinuteCast, astronomy, and EU-only pollen note", async () => {
    const now = new Date();
    const baseDate = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0)
    );
    const times: string[] = [];
    const pm25: number[] = [];
    const dust: number[] = [];
    const aod: number[] = [];
    const birchPollen: Array<number | null> = [];

    for (let h = 0; h < 120; h += 1) {
      const dt = new Date(baseDate.getTime() + h * 3600_000);
      times.push(dt.toISOString().slice(0, 16));
      pm25.push(h % 24 >= 12 && h % 24 <= 15 ? 38 : 112);
      dust.push(44);
      aod.push(0.75);
      birchPollen.push(null);
    }

    const dailyTimes = Array.from({ length: 5 }, (_, d) =>
      new Date(baseDate.getTime() + d * 86_400_000).toISOString().slice(0, 10)
    );

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("air-quality-api.open-meteo.com")) {
        expect(url).toContain("forecast_days=5");
        expect(url).toContain("aerosol_optical_depth");
        expect(url).toContain("birch_pollen");
        return new Response(
          JSON.stringify({
            utc_offset_seconds: 0,
            hourly: {
              time: times,
              pm2_5: pm25,
              pm10: pm25.map((v) => v * 1.5),
              nitrogen_dioxide: pm25.map(() => 48),
              ozone: pm25.map(() => 34),
              sulphur_dioxide: pm25.map(() => 14),
              carbon_monoxide: pm25.map(() => 950),
              dust,
              aerosol_optical_depth: aod,
              birch_pollen: birchPollen,
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes("api.open-meteo.com/v1/forecast")) {
        expect(url).toContain("forecast_days=5");
        expect(url).toContain("forecast_minutely_15=8");
        return new Response(
          JSON.stringify({
            utc_offset_seconds: 0,
            minutely_15: {
              time: Array.from({ length: 8 }, (_, idx) =>
                new Date(now.getTime() + idx * 15 * 60_000).toISOString().slice(0, 16)
              ),
              precipitation: [0, 0, 0.3, 0.5, 0, 0, 0, 0],
              weather_code: [1, 1, 61, 61, 2, 1, 1, 1],
            },
            hourly: {
              time: times.slice(0, 48),
              temperature_2m: times.slice(0, 48).map((_, idx) => (idx % 24 >= 12 ? 21 : 10)),
              apparent_temperature: times.slice(0, 48).map((_, idx) => (idx % 24 >= 12 ? 20 : 9)),
              relative_humidity_2m: times.slice(0, 48).map((_, idx) => (idx % 24 >= 12 ? 45 : 75)),
              dew_point_2m: times.slice(0, 48).map(() => 6.2),
              wind_speed_10m: times.slice(0, 48).map(() => 7.5),
              wind_gusts_10m: times.slice(0, 48).map(() => 14.2),
              wind_direction_10m: times.slice(0, 48).map(() => 305),
              pressure_msl: times.slice(0, 48).map((_, idx) => 1016 + (idx % 6) * 0.4),
              precipitation_probability: times.slice(0, 48).map(() => 15),
              precipitation: times.slice(0, 48).map(() => 0),
              uv_index: times.slice(0, 48).map((_, idx) => (idx % 24 >= 11 && idx % 24 <= 15 ? 5 : 0)),
              weather_code: times.slice(0, 48).map(() => 2),
              cloud_cover: times.slice(0, 48).map(() => 30),
              cloud_cover_low: times.slice(0, 48).map(() => 22),
              cloud_cover_mid: times.slice(0, 48).map(() => 10),
              visibility: times.slice(0, 48).map(() => 4200),
              is_day: times.slice(0, 48).map((_, idx) => (idx % 24 >= 6 && idx % 24 <= 17 ? 1 : 0)),
              shortwave_radiation: times.slice(0, 48).map((_, idx) => (idx % 24 >= 10 && idx % 24 <= 15 ? 620 : 0)),
              cape: times.slice(0, 48).map(() => 90),
              boundary_layer_height: times.slice(0, 48).map(() => 240),
            },
            daily: {
              time: dailyTimes,
              weather_code: dailyTimes.map(() => 2),
              temperature_2m_max: dailyTimes.map(() => 22),
              temperature_2m_min: dailyTimes.map(() => 9),
              apparent_temperature_max: dailyTimes.map(() => 21),
              apparent_temperature_min: dailyTimes.map(() => 8),
              sunrise: dailyTimes.map((d) => `${d}T06:50`),
              sunset: dailyTimes.map((d) => `${d}T17:25`),
              daylight_duration: dailyTimes.map(() => 38100),
              sunshine_duration: dailyTimes.map(() => 27000),
              uv_index_max: dailyTimes.map(() => 5.2),
              precipitation_sum: dailyTimes.map(() => 0.4),
              precipitation_probability_max: dailyTimes.map(() => 20),
              wind_speed_10m_max: dailyTimes.map(() => 14),
              wind_gusts_10m_max: dailyTimes.map(() => 21),
              wind_direction_10m_dominant: dailyTimes.map(() => 305),
              moonrise: dailyTimes.map((d) => `${d}T19:15`),
              moonset: dailyTimes.map((d) => `${d}T07:45`),
              moon_phase: dailyTimes.map(() => 0.52),
            },
          }),
          { status: 200 }
        );
      }
      return new Response("Not Found", { status: 404 });
    });

    const res = await getAirQuality(
      new NextRequest(
        "http://localhost/api/air-quality?lat=28.6139&lon=77.209&city=New+Delhi&standard=US_EPA"
      )
    );
    expect(res.status).toBe(200);
    const report = (await res.json()) as {
      hourlyForecast: unknown[];
      minuteCast?: unknown[];
      subDayPeriods?: Array<{ period: string }>;
      dayNight?: { daytime: { narrative: string }; nighttime: { narrative: string } };
      dailyForecast?: Array<{ aqAvailable: boolean; aqiPeak?: number }>;
      astronomy?: { moonPhaseLabel: string };
      allergyHealth?: Array<{ key: string; available?: boolean; note?: string }>;
      weather: { indoorComfortLabel?: string; cloudCeilingM?: number | null };
      pollutants: { dust?: number; aerosolOpticalDepth?: number };
    };

    expect(report.hourlyForecast).toHaveLength(24);
    expect(report.minuteCast).toHaveLength(8);
    expect(report.subDayPeriods?.map((p) => p.period)).toEqual([
      "morning",
      "afternoon",
      "evening",
      "overnight",
    ]);
    expect(report.dayNight?.daytime.narrative).toContain("RealFeel");
    expect(report.dailyForecast).toHaveLength(5);
    expect(report.dailyForecast?.every((d) => d.aqAvailable && (d.aqiPeak ?? 0) > 0)).toBe(true);
    expect(report.astronomy?.moonPhaseLabel).toBe("Full Moon");
    expect(report.allergyHealth).toHaveLength(8);
    const pollenCard = report.allergyHealth?.find((c) => c.key === "pollen");
    expect(pollenCard?.available).toBe(false);
    expect(pollenCard?.note).toContain("Europe");
    expect(report.weather.indoorComfortLabel).toBe("Ideal");
    expect(report.weather.cloudCeilingM).toBeGreaterThan(0);
    expect(report.pollutants.dust).toBe(44);
    expect(report.pollutants.aerosolOpticalDepth).toBe(0.75);
  });

  it("grounds chat in viewed city/coords, prevents ?city= cache poisoning, blocks cross-site 403, enforces 400/404/429/503, and verifies Google OAuth removal", async () => {
    installFetchMock();

    // 1. Chat grounded in viewed London coordinates/city while active profile is New Delhi
    const viewedChatRes = await postChat(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profileId: "profile-delhi-mehta",
          message: "Should we open windows today?",
          standard: "US_EPA",
          city: "London",
          lat: 51.5074,
          lon: -0.1278,
        }),
      })
    );
    expect(viewedChatRes.status).toBe(200);
    const viewedChat = (await viewedChatRes.json()) as {
      assistantMessage: { content: string; citedMetricDigest?: string };
      telemetry: { contextDigest: string };
    };
    expect(viewedChat.assistantMessage.content).toContain("London");
    expect(viewedChat.assistantMessage.citedMetricDigest).toContain("London");
    expect(viewedChat.telemetry.contextDigest).toContain("London, United Kingdom");

    // 2. ?city= sanitation & shared telemetryCache poisoning protection
    expect(
      (
        await getAirQuality(
          new NextRequest(
            "http://localhost/api/air-quality?lat=10.12&lon=20.34&city=%3Cscript%3E"
          )
        )
      ).status
    ).toBe(400);

    const customLabelRes = await getAirQuality(
      new NextRequest(
        "http://localhost/api/air-quality?lat=10.12&lon=20.34&city=TempVillage"
      )
    );
    expect(customLabelRes.status).toBe(200);
    expect(((await customLabelRes.json()) as { city: string }).city).toBe("TempVillage");

    const plainCoordRes = await getAirQuality(
      new NextRequest("http://localhost/api/air-quality?lat=10.12&lon=20.34")
    );
    expect(plainCoordRes.status).toBe(200);
    expect(((await plainCoordRes.json()) as { city: string }).city).toBe("10.12, 20.34");

    // 3. Cross-origin simple-request mutating CSRF rejection -> 403
    const crossOriginRes = await postProfiles(
      new Request("http://localhost/api/profiles", {
        method: "POST",
        headers: {
          "Content-Type": "text/plain",
          Origin: "https://evil.example",
          "Sec-Fetch-Site": "cross-site",
        },
        body: JSON.stringify({ city: "London" }),
      })
    );
    expect(crossOriginRes.status).toBe(403);

    const sameOriginRes = await postAuthLogout(
      new Request("http://localhost/api/auth/logout", {
        method: "POST",
        headers: {
          Origin: "http://localhost",
          "Sec-Fetch-Site": "same-origin",
        },
      })
    );
    expect(sameOriginRes.status).toBe(200);

    // 4. Comprehensive 400/404 validation across endpoints
    expect(
      (
        await postImpactSimulate(
          new Request("http://localhost/api/impact/simulate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ambientPm25: -5 }),
          })
        )
      ).status
    ).toBe(400);

    expect(
      (
        await postRoutineGenerate(
          new Request("http://localhost/api/routines/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ profileId: "missing-profile-999" }),
          })
        )
      ).status
    ).toBe(404);

    expect(
      (
        await postRoutineGenerate(
          new Request("http://localhost/api/routines/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ profileId: "profile-delhi-mehta", lat: 28.6 }),
          })
        )
      ).status
    ).toBe(400);

    expect(
      (await getRoutine(new NextRequest("http://localhost/api/routines/generate"))).status
    ).toBe(400);
    expect(
      (
        await getRoutine(
          new NextRequest("http://localhost/api/routines/generate?profileId=missing-999")
        )
      ).status
    ).toBe(404);

    expect(
      (
        await postChat(
          new Request("http://localhost/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ profileId: "missing-999", message: "Hi" }),
          })
        )
      ).status
    ).toBe(404);
    expect(
      (
        await postChat(
          new Request("http://localhost/api/chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              profileId: "profile-delhi-mehta",
              message: "a".repeat(2005),
            }),
          })
        )
      ).status
    ).toBe(400);

    expect(
      (
        await postLogs(
          new Request("http://localhost/api/logs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              profileId: "missing-999",
              actionKey: "k",
              title: "t",
              category: "filtration",
            }),
          })
        )
      ).status
    ).toBe(404);
    expect(
      (
        await postLogs(
          new Request("http://localhost/api/logs", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              profileId: "profile-delhi-mehta",
              actionKey: "k",
              title: "t",
              category: "filtration",
              co2eSavedKg: 1e300,
            }),
          })
        )
      ).status
    ).toBe(400);
    expect(
      (await deleteLogs(new NextRequest("http://localhost/api/logs"))).status
    ).toBe(400);
    expect(
      (await deleteLogs(new NextRequest("http://localhost/api/logs?id=missing-log"))).status
    ).toBe(404);

    expect(
      (
        await patchProfileById(
          new Request("http://localhost/api/profiles/profile-delhi-mehta", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({}),
          }),
          { params: Promise.resolve({ id: "profile-delhi-mehta" }) }
        )
      ).status
    ).toBe(400);
    expect(
      (
        await patchProfileById(
          new Request("http://localhost/api/profiles/missing-id", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ usesCandles: true }),
          }),
          { params: Promise.resolve({ id: "missing-id" }) }
        )
      ).status
    ).toBe(404);
    expect(
      (
        await deleteProfileById(
          new Request("http://localhost/api/profiles/missing-id", { method: "DELETE" }),
          { params: Promise.resolve({ id: "missing-id" }) }
        )
      ).status
    ).toBe(404);

    expect(
      (
        await getAirQuality(
          new NextRequest("http://localhost/api/air-quality?city=Delhi&standard=INVALID")
        )
      ).status
    ).toBe(400);
    expect(
      (
        await getAirQuality(
          new NextRequest("http://localhost/api/air-quality?lat=28.6")
        )
      ).status
    ).toBe(400);
    expect(
      (
        await getAirQuality(
          new NextRequest("http://localhost/api/air-quality?lat=999&lon=77")
        )
      ).status
    ).toBe(400);
    expect(
      (
        await getAirQuality(
          new NextRequest("http://localhost/api/air-quality?lat=abc&lon=77")
        )
      ).status
    ).toBe(400);

    expect(
      (
        await postAuthDemo(
          new Request("http://localhost/api/auth/demo", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "Mehta", email: "not-an-email" }),
          })
        )
      ).status
    ).toBe(400);
    expect(
      (
        await postAuthDemo(
          new Request("http://localhost/api/auth/demo", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: "A\u0007\u200B" }),
          })
        )
      ).status
    ).toBe(400);

    // 5. Rate limiter 429 checks on plan, mutation, and lookup limiters
    for (let i = 0; i < 30; i += 1) {
      planGenerationRateLimiter.check("198.51.100.8");
    }
    expect(
      (
        await postRoutineGenerate(
          new Request("http://localhost/api/routines/generate", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-real-ip": "198.51.100.8",
            },
            body: JSON.stringify({ profileId: "profile-delhi-mehta" }),
          })
        )
      ).status
    ).toBe(429);

    for (let i = 0; i < 65; i += 1) {
      mutationRateLimiter.check("198.51.100.9");
    }
    expect(
      (
        await postProfiles(
          new Request("http://localhost/api/profiles", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-real-ip": "198.51.100.9",
            },
            body: JSON.stringify({ city: "x" }),
          })
        )
      ).status
    ).toBe(429);

    for (let i = 0; i < 125; i += 1) {
      lookupRateLimiter.check("198.51.100.10");
    }
    expect(
      (
        await getProfiles(
          new Request("http://localhost/api/profiles", {
            headers: { "x-real-ip": "198.51.100.10" },
          })
        )
      ).status
    ).toBe(429);
    expect(
      (
        await getLogs(
          new Request("http://localhost/api/logs", {
            headers: { "x-real-ip": "198.51.100.10" },
          })
        )
      ).status
    ).toBe(429);

    // 6. /api/health returns 503 when DB is unavailable
    vi.spyOn(dbClient, "checkDatabaseHealth").mockResolvedValueOnce(false);
    const degradedHealth = await getHealth();
    expect(degradedHealth.status).toBe(503);
    const degradedBody = (await degradedHealth.json()) as { ok: boolean; database: boolean };
    expect(degradedBody.ok).toBe(false);
    expect(degradedBody.database).toBe(false);

    // 7. Verify removed Google OAuth endpoints do not exist in App Router
    expect(
      fs.existsSync(path.resolve(process.cwd(), "src/app/api/auth/google/route.ts"))
    ).toBe(false);
    expect(
      fs.existsSync(
        path.resolve(process.cwd(), "src/app/api/auth/google/callback/route.ts")
      )
    ).toBe(false);
  });
});
