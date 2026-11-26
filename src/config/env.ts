import { z } from "zod";

if (typeof window !== "undefined") {
  throw new Error("src/config/env.ts is server-only and must never be imported in client code.");
}

const optionalNonEmptyString = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined));

function optionalPositiveInt(defaultValue: number) {
  return z
    .string()
    .trim()
    .optional()
    .transform((raw) => {
      if (!raw) return defaultValue;
      const parsed = Number(raw);
      return Number.isInteger(parsed) && parsed > 0 ? parsed : defaultValue;
    });
}

const ServerEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).catch("development"),
  VERCEL: optionalNonEmptyString,
  GEMINI_API_KEY: optionalNonEmptyString,
  GEMINI_MODEL: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : "gemini-3.1-flash-lite")),
  GOOGLE_MAPS_API_KEY: optionalNonEmptyString,
  NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: optionalNonEmptyString,
  GOOGLE_CLIENT_ID: optionalNonEmptyString,
  GOOGLE_CLIENT_SECRET: optionalNonEmptyString,
  AUTH_SECRET: optionalNonEmptyString,
  DATABASE_URL: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : "file:./data/vayuguard.db")),
  DATABASE_AUTH_TOKEN: optionalNonEmptyString,
  AQ_CACHE_TTL_MS: optionalPositiveInt(15 * 60 * 1000),
  EXTERNAL_API_TIMEOUT_MS: optionalPositiveInt(8_000),
  GEMINI_PLAN_TIMEOUT_MS: optionalPositiveInt(11_000),
  GEMINI_CHAT_TIMEOUT_MS: optionalPositiveInt(10_000),
  RATE_LIMIT_WINDOW_MS: optionalPositiveInt(60_000),
  RATE_LIMIT_PLAN_MAX: optionalPositiveInt(25),
  RATE_LIMIT_CHAT_MAX: optionalPositiveInt(35),
});

export type ServerEnv = z.infer<typeof ServerEnvSchema> & {
  isVercel: boolean;
  isProduction: boolean;
  hasGeminiApiKey: boolean;
  hasGoogleMapsApiKey: boolean;
  hasBrowserMapsApiKey: boolean;
  hasGoogleOAuthConfigured: boolean;
};

/**
 * Parses and normalizes server environment variables with safe local defaults.
 * Reads live `process.env` so runtime and test overrides take effect immediately,
 * and never throws when optional API keys are omitted so fallback modes stay available.
 */
export function getServerEnv(): ServerEnv {
  const parsed = ServerEnvSchema.parse({
    NODE_ENV: process.env.NODE_ENV,
    VERCEL: process.env.VERCEL,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    GOOGLE_MAPS_API_KEY: process.env.GOOGLE_MAPS_API_KEY,
    NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    AUTH_SECRET: process.env.AUTH_SECRET,
    DATABASE_URL: process.env.DATABASE_URL,
    DATABASE_AUTH_TOKEN: process.env.DATABASE_AUTH_TOKEN,
    AQ_CACHE_TTL_MS: process.env.AQ_CACHE_TTL_MS,
    EXTERNAL_API_TIMEOUT_MS: process.env.EXTERNAL_API_TIMEOUT_MS,
    GEMINI_PLAN_TIMEOUT_MS: process.env.GEMINI_PLAN_TIMEOUT_MS,
    GEMINI_CHAT_TIMEOUT_MS: process.env.GEMINI_CHAT_TIMEOUT_MS,
    RATE_LIMIT_WINDOW_MS: process.env.RATE_LIMIT_WINDOW_MS,
    RATE_LIMIT_PLAN_MAX: process.env.RATE_LIMIT_PLAN_MAX,
    RATE_LIMIT_CHAT_MAX: process.env.RATE_LIMIT_CHAT_MAX,
  });

  return {
    ...parsed,
    isVercel: parsed.VERCEL === "1",
    isProduction: parsed.NODE_ENV === "production",
    hasGeminiApiKey: Boolean(parsed.GEMINI_API_KEY),
    hasGoogleMapsApiKey: Boolean(parsed.GOOGLE_MAPS_API_KEY),
    hasBrowserMapsApiKey: Boolean(parsed.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY),
    hasGoogleOAuthConfigured: Boolean(parsed.GOOGLE_CLIENT_ID && parsed.GOOGLE_CLIENT_SECRET),
  };
}

/**
 * Returns non-empty secret values configured in the server environment for log/error redaction.
 */
export function getConfiguredSecrets(): string[] {
  const env = getServerEnv();
  return [
    env.GEMINI_API_KEY,
    env.GOOGLE_MAPS_API_KEY,
    env.GOOGLE_CLIENT_SECRET,
    env.AUTH_SECRET,
    env.DATABASE_AUTH_TOKEN,
  ].filter((value): value is string => Boolean(value && value.length >= 6));
}
