import { z } from "zod";

if (typeof window !== "undefined") {
  throw new Error("src/lib/env.ts is server-only and must never be imported in client code.");
}

const optionalNonEmptyString = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined));

const ServerEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).catch("development"),
  GEMINI_API_KEY: optionalNonEmptyString,
  GEMINI_MODEL: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : "gemini-3.1-flash-lite")),
  GOOGLE_MAPS_API_KEY: optionalNonEmptyString,
  DATABASE_URL: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : "file:./data/vayuguard.db")),
  DATABASE_AUTH_TOKEN: optionalNonEmptyString,
});

export type ServerEnv = z.infer<typeof ServerEnvSchema> & {
  hasGeminiApiKey: boolean;
  hasGoogleMapsApiKey: boolean;
};

/**
 * Parses and normalizes server environment variables with safe local defaults.
 * Never throws when optional API keys are omitted so deterministic fallback modes work out of the box.
 */
export function getServerEnv(): ServerEnv {
  const parsed = ServerEnvSchema.parse({
    NODE_ENV: process.env.NODE_ENV,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    GOOGLE_MAPS_API_KEY: process.env.GOOGLE_MAPS_API_KEY,
    DATABASE_URL: process.env.DATABASE_URL,
    DATABASE_AUTH_TOKEN: process.env.DATABASE_AUTH_TOKEN,
  });

  return {
    ...parsed,
    hasGeminiApiKey: Boolean(parsed.GEMINI_API_KEY),
    hasGoogleMapsApiKey: Boolean(parsed.GOOGLE_MAPS_API_KEY),
  };
}
