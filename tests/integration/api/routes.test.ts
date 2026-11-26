import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getAirQuality } from "@/app/api/air-quality/route";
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
import { resetDbClientForTests } from "@/db/client";
import { clearAirQualityCachesForTests } from "@/lib/services/air-quality";
import {
  chatRateLimiter,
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
  const wind: number[] = [];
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
    wind.push(isAfternoon ? 14.0 : 3.2);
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
      hourly: {
        time: times,
        temperature_2m: temp,
        wind_speed_10m: wind,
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

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_MAPS_API_KEY;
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
  });

  it("GET /api/health returns database ok, X-Request-Id, and capability flags", async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Request-Id")).toBeTruthy();
    const body = (await res.json()) as {
      ok: boolean;
      database: boolean;
      aiConfigured: boolean;
      mapsConfigured: boolean;
      timestampIso: string;
    };
    expect(body.ok).toBe(true);
    expect(body.database).toBe(true);
    expect(body.aiConfigured).toBe(false);
    expect(body.mapsConfigured).toBe(false);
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
      hourlyForecast: unknown[];
    };
    expect(report1.city).toBe("New Delhi");
    expect(report1.source).toBe("open-meteo");
    expect(report1.standard).toBe("INDIA_CPCB");
    expect(report1.aqi).toBeGreaterThan(0);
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
});
