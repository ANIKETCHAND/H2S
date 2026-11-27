import { getServerEnv } from "./env";

if (typeof window !== "undefined") {
  throw new Error(
    "src/config/server.config.ts is server-only and must never be imported in client code."
  );
}

export interface OfflineCityLocation {
  readonly city: string;
  readonly country: string;
  readonly lat: number;
  readonly lon: number;
}

/**
 * External upstream API base URLs separated from provider implementations.
 */
export const EXTERNAL_API_URLS = {
  googleGeocoding: "https://maps.googleapis.com/maps/api/geocode/json",
  googleAirQualityCurrent: "https://airquality.googleapis.com/v1/currentConditions:lookup",
  googleAirQualityForecast: "https://airquality.googleapis.com/v1/forecast:lookup",
  googleAirQualityHeatmapTiles: "https://airquality.googleapis.com/v1/mapTypes",
  googleWeatherCurrent: "https://weather.googleapis.com/v1/currentConditions:lookup",
  googleWeatherHourly: "https://weather.googleapis.com/v1/forecast/hours:lookup",
  googleWeatherDaily: "https://weather.googleapis.com/v1/forecast/days:lookup",
  googleOAuthAuthorize: "https://accounts.google.com/o/oauth2/v2/auth",
  googleOAuthToken: "https://oauth2.googleapis.com/token",
  googleOAuthUserInfo: "https://openidconnect.googleapis.com/v1/userinfo",
  openMeteoGeocoding: "https://geocoding-api.open-meteo.com/v1/search",
  openMeteoAirQuality: "https://air-quality-api.open-meteo.com/v1/air-quality",
  openMeteoWeather: "https://api.open-meteo.com/v1/forecast",
  rainViewerMaps: "https://api.rainviewer.com/public/weather-maps.json",
  rainViewerTileHost: "https://tilecache.rainviewer.com",
} as const;

/**
 * Offline fallback city coordinate directory used when upstream geocoders are unreachable.
 */
export const KNOWN_OFFLINE_CITIES: Readonly<Record<string, OfflineCityLocation>> = {
  "new delhi": { city: "New Delhi", country: "India", lat: 28.6139, lon: 77.209 },
  delhi: { city: "New Delhi", country: "India", lat: 28.6139, lon: 77.209 },
  bengaluru: { city: "Bengaluru", country: "India", lat: 12.9716, lon: 77.5946 },
  bangalore: { city: "Bengaluru", country: "India", lat: 12.9716, lon: 77.5946 },
  mumbai: { city: "Mumbai", country: "India", lat: 19.076, lon: 72.8777 },
  kolkata: { city: "Kolkata", country: "India", lat: 22.5726, lon: 88.3639 },
  chennai: { city: "Chennai", country: "India", lat: 13.0827, lon: 80.2707 },
  london: { city: "London", country: "United Kingdom", lat: 51.5074, lon: -0.1278 },
  "salt lake city": {
    city: "Salt Lake City",
    country: "United States",
    lat: 40.7608,
    lon: -111.891,
  },
  "los angeles": {
    city: "Los Angeles",
    country: "United States",
    lat: 34.0522,
    lon: -118.2437,
  },
  "new york": { city: "New York", country: "United States", lat: 40.7128, lon: -74.006 },
  beijing: { city: "Beijing", country: "China", lat: 39.9042, lon: 116.4074 },
  lahore: { city: "Lahore", country: "Pakistan", lat: 31.5204, lon: 74.3587 },
  paris: { city: "Paris", country: "France", lat: 48.8566, lon: 2.3522 },
  tokyo: { city: "Tokyo", country: "Japan", lat: 35.6762, lon: 139.6503 },
};

/**
 * Static AI model cascade and prompt configuration.
 */
export const AI_MODEL_CONFIG = {
  fallbackModels: [
    "gemini-3.1-flash-lite",
    "gemini-3.5-flash-lite",
    "gemini-3.6-flash",
  ] as readonly string[],
  planTemperature: 0.25,
  chatTemperature: 0.3,
  systemPromptPreviewMaxChars: 220,
  maxChatHistoryTurns: 6,
  maxForecastHoursInPrompt: 12,
  maxHistoryMessageChars: 300,
} as const;

/**
 * Static database & HTTP request safety defaults.
 */
export const INFRASTRUCTURE_CONFIG = {
  vercelTmpDatabaseUrl: "file:/tmp/vayuguard.db",
  maxJsonBodyBytes: 256 * 1024,
  rateLimiterMaxBuckets: 1000,
  airQualityForecastHours: 24,
  airQualityForecastDays: 5,
  weatherForecastDays: 10,
  rainViewerCacheTtlMs: 10 * 60 * 1000,
  defaultChatHistoryLimit: 30,
  defaultChatServiceHistoryLimit: 10,
  defaultActionLogLimit: 50,
  recentActionsDisplayLimit: 25,
  sessionCookieName: "vayuguard_session",
  oauthStateCookieName: "vayuguard_oauth_state",
  sessionMaxAgeSeconds: 60 * 60 * 24 * 7,
  oauthStateMaxAgeSeconds: 60 * 10,
  heatmapTileProxyPath: "/api/maps/aq-tile" as const,
  radarTileProxyPath: "/api/maps/radar-tile" as const,
} as const;

/**
 * Builds the live server runtime configuration combining validated environment variables
 * with infrastructure defaults.
 */
export function getServerConfig() {
  const env = getServerEnv();
  return {
    env,
    urls: EXTERNAL_API_URLS,
    ai: {
      ...AI_MODEL_CONFIG,
      primaryModel: env.GEMINI_MODEL,
      apiKey: env.GEMINI_API_KEY,
      planTimeoutMs: env.GEMINI_PLAN_TIMEOUT_MS,
      chatTimeoutMs: env.GEMINI_CHAT_TIMEOUT_MS,
    },
    airQuality: {
      cacheTtlMs: env.AQ_CACHE_TTL_MS,
      fetchTimeoutMs: env.EXTERNAL_API_TIMEOUT_MS,
      googleMapsApiKey: env.GOOGLE_MAPS_API_KEY,
      forecastHours: INFRASTRUCTURE_CONFIG.airQualityForecastHours,
      forecastDays: INFRASTRUCTURE_CONFIG.airQualityForecastDays,
      weatherForecastDays: INFRASTRUCTURE_CONFIG.weatherForecastDays,
    },
    maps: {
      serverApiKey: env.GOOGLE_MAPS_API_KEY,
      browserApiKey: env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? null,
      interactiveGoogleMaps: Boolean(env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY),
      heatmapTileProxyPath: INFRASTRUCTURE_CONFIG.heatmapTileProxyPath,
      radarTileProxyPath: INFRASTRUCTURE_CONFIG.radarTileProxyPath,
    },
    radar: {
      rainViewerMapsUrl: EXTERNAL_API_URLS.rainViewerMaps,
      rainViewerTileHost: EXTERNAL_API_URLS.rainViewerTileHost,
      cacheTtlMs: env.AQ_CACHE_TTL_MS,
      rainViewerCacheTtlMs: INFRASTRUCTURE_CONFIG.rainViewerCacheTtlMs,
      fetchTimeoutMs: env.EXTERNAL_API_TIMEOUT_MS,
    },
    auth: {
      googleClientId: env.GOOGLE_CLIENT_ID,
      googleClientSecret: env.GOOGLE_CLIENT_SECRET,
      googleOAuthConfigured: env.hasGoogleOAuthConfigured,
      authSecret: env.AUTH_SECRET,
      sessionCookieName: INFRASTRUCTURE_CONFIG.sessionCookieName,
      oauthStateCookieName: INFRASTRUCTURE_CONFIG.oauthStateCookieName,
      sessionMaxAgeSeconds: INFRASTRUCTURE_CONFIG.sessionMaxAgeSeconds,
      oauthStateMaxAgeSeconds: INFRASTRUCTURE_CONFIG.oauthStateMaxAgeSeconds,
    },
    rateLimits: {
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      planMaxRequests: env.RATE_LIMIT_PLAN_MAX,
      chatMaxRequests: env.RATE_LIMIT_CHAT_MAX,
      maxBuckets: INFRASTRUCTURE_CONFIG.rateLimiterMaxBuckets,
    },
    database: {
      url: env.DATABASE_URL,
      authToken: env.DATABASE_AUTH_TOKEN,
      isVercel: env.isVercel,
      vercelTmpDatabaseUrl: INFRASTRUCTURE_CONFIG.vercelTmpDatabaseUrl,
    },
    http: {
      maxJsonBodyBytes: INFRASTRUCTURE_CONFIG.maxJsonBodyBytes,
    },
  };
}
