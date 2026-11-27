import { APP_CONFIG } from "@/config/app.config";
import type {
  ActionLogInput,
  ActionLogRecord,
  AirQualityReport,
  AqiStandard,
  ChatMessageRecord,
  ChatRequest,
  ChatResponse,
  CommunitySummary,
  DemoSignInRequest,
  GeneratedSmogPlan,
  HealthStatus,
  HouseholdProfile,
  HouseholdProfileInput,
  ImpactSimulationInput,
  ImpactSimulationResult,
  MapsConfigResponse,
  RadarGridResponse,
  SessionStatusResponse,
  UserSession,
} from "@/types/contracts";

export class ApiClientError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
  }
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const data: unknown = await response.json();
    if (data && typeof data === "object") {
      const record = data as Record<string, unknown>;
      if (typeof record.error === "string" && record.error.trim().length > 0) {
        return record.error;
      }
      if (typeof record.message === "string" && record.message.trim().length > 0) {
        return record.message;
      }
    }
  } catch {
    // Fall back to HTTP status text if body isn't JSON
  }
  return `Request failed (${response.status} ${response.statusText || "Error"})`;
}

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    signal: init?.signal ?? AbortSignal.timeout(APP_CONFIG.timings.apiRequestTimeoutMs),
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const message = await parseErrorMessage(response);
    throw new ApiClientError(message, response.status);
  }

  return (await response.json()) as T;
}

export async function fetchHealth(): Promise<HealthStatus> {
  return requestJson<HealthStatus>("/api/health", { cache: "no-store" });
}

export async function fetchAirQuality(params: {
  city?: string;
  lat?: number;
  lon?: number;
  standard: AqiStandard;
}): Promise<AirQualityReport> {
  const search = new URLSearchParams();
  if (params.city && params.city.trim().length > 0) {
    search.set("city", params.city.trim());
  } else if (typeof params.lat === "number" && typeof params.lon === "number") {
    search.set("lat", String(params.lat));
    search.set("lon", String(params.lon));
  }
  search.set("standard", params.standard);
  return requestJson<AirQualityReport>(`/api/air-quality?${search.toString()}`, {
    cache: "no-store",
  });
}

export async function fetchProfiles(): Promise<HouseholdProfile[]> {
  const res = await requestJson<{ profiles: HouseholdProfile[] }>("/api/profiles", {
    cache: "no-store",
  });
  return res.profiles;
}

export async function createProfile(
  input: HouseholdProfileInput,
): Promise<HouseholdProfile> {
  const res = await requestJson<{ profile: HouseholdProfile }>("/api/profiles", {
    method: "POST",
    body: JSON.stringify(input),
  });
  return res.profile;
}

export async function updateProfile(
  id: string,
  input: Partial<HouseholdProfileInput>,
): Promise<HouseholdProfile> {
  const res = await requestJson<{ profile: HouseholdProfile }>(
    `/api/profiles/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
  return res.profile;
}

export async function deleteProfile(id: string): Promise<void> {
  await requestJson<{ deletedId: string }>(`/api/profiles/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function fetchRoutineState(profileId: string): Promise<{
  plan: GeneratedSmogPlan | null;
  history: ChatMessageRecord[];
}> {
  const search = new URLSearchParams({ profileId });
  return requestJson<{ plan: GeneratedSmogPlan | null; history: ChatMessageRecord[] }>(
    `/api/routines/generate?${search.toString()}`,
    { cache: "no-store" },
  );
}

export async function generateSmogPlan(params: {
  profileId: string;
  standard: AqiStandard;
  city: string;
  lat: number;
  lon: number;
}): Promise<{ plan: GeneratedSmogPlan; airQuality: AirQualityReport }> {
  return requestJson<{ plan: GeneratedSmogPlan; airQuality: AirQualityReport }>(
    "/api/routines/generate",
    {
      method: "POST",
      body: JSON.stringify(params),
    },
  );
}

export async function simulateImpact(
  input: ImpactSimulationInput,
  signal?: AbortSignal,
): Promise<ImpactSimulationResult> {
  return requestJson<ImpactSimulationResult>("/api/impact/simulate", {
    method: "POST",
    body: JSON.stringify(input),
    signal,
  });
}

export async function fetchCommunityLogs(): Promise<CommunitySummary> {
  const res = await requestJson<{ summary: CommunitySummary }>("/api/logs", {
    cache: "no-store",
  });
  return res.summary;
}

export async function logCommunityAction(
  input: ActionLogInput,
): Promise<{ log: ActionLogRecord; summary: CommunitySummary }> {
  return requestJson<{ log: ActionLogRecord; summary: CommunitySummary }>("/api/logs", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function deleteCommunityLog(
  id: string,
): Promise<{ deletedId: string; summary: CommunitySummary }> {
  const search = new URLSearchParams({ id });
  return requestJson<{ deletedId: string; summary: CommunitySummary }>(
    `/api/logs?${search.toString()}`,
    {
      method: "DELETE",
    },
  );
}

export async function sendChatMessage(request: ChatRequest): Promise<ChatResponse> {
  return requestJson<ChatResponse>("/api/chat", {
    method: "POST",
    body: JSON.stringify(request),
  });
}

export async function fetchAuthSession(): Promise<SessionStatusResponse> {
  return requestJson<SessionStatusResponse>("/api/auth/session", {
    cache: "no-store",
  });
}

export async function signInDemoFamily(
  input: DemoSignInRequest,
): Promise<{ user: UserSession }> {
  return requestJson<{ user: UserSession }>("/api/auth/demo", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function signOutSession(): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>("/api/auth/logout", {
    method: "POST",
  });
}

export async function fetchMapsConfig(): Promise<MapsConfigResponse> {
  return requestJson<MapsConfigResponse>("/api/maps/config", {
    cache: "no-store",
  });
}

export async function fetchRadarGrid(
  lat: number,
  lon: number,
): Promise<RadarGridResponse> {
  const search = new URLSearchParams({
    lat: String(lat),
    lon: String(lon),
  });
  return requestJson<RadarGridResponse>(`/api/maps/radar?${search.toString()}`, {
    cache: "no-store",
  });
}
