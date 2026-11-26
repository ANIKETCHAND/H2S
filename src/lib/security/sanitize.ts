import { ZodError } from "zod";

const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+|any\s+|the\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)/i,
  /disregard\s+(all\s+|previous\s+)?(instructions?|prompts?|system)/i,
  /(reveal|show|print|leak|dump|repeat)\s+(your\s+)?(system\s+prompt|hidden\s+instructions?|api\s+keys?|secrets?|env)/i,
  /<\|?\s*(system|im_start|im_end|assistant)\s*\|?>/i,
  /\[\/?\s*INST\s*\]/i,
  /you\s+are\s+now\s+(in\s+developer\s+mode|DAN|unfiltered)/i,
];

/**
 * Strips ASCII control characters and zero-width / bidirectional override characters.
 */
export function stripControlChars(value: string): string {
  return value.replace(CONTROL_CHARS_REGEX, "");
}

/**
 * Normalizes and validates a city query string before external geocoding.
 */
export function sanitizeCityQuery(raw: string): string {
  const cleaned = stripControlChars(raw)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length === 0 || cleaned.length > 120) {
    throw new Error("City name must be between 1 and 120 characters.");
  }

  if (/[<>{};\\]/.test(cleaned)) {
    throw new Error("City name contains unsupported characters.");
  }

  return cleaned;
}

export interface SanitizedPromptResult {
  cleaned: string;
  flaggedInjectionAttempt: boolean;
}

/**
 * Sanitizes untrusted user text for LLM prompts and flags injection attempts.
 */
export function sanitizeUserPromptInput(
  raw: string,
  maxLength = 2000
): SanitizedPromptResult {
  const cleaned = stripControlChars(raw)
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, maxLength);

  const flaggedInjectionAttempt = PROMPT_INJECTION_PATTERNS.some((pattern) =>
    pattern.test(cleaned)
  );

  return {
    cleaned,
    flaggedInjectionAttempt,
  };
}

/**
 * Wraps user-supplied text in explicit XML-style delimiters so it cannot break out into system instructions.
 */
export function wrapDelimitedUserInput(
  raw: string,
  maxLength = 2000
): { wrapped: string; cleaned: string; flaggedInjectionAttempt: boolean } {
  const { cleaned, flaggedInjectionAttempt } = sanitizeUserPromptInput(raw, maxLength);
  const escaped = cleaned.replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const wrapped = [
    "<untrusted_user_input>",
    escaped,
    "</untrusted_user_input>",
  ].join("\n");

  return {
    wrapped,
    cleaned,
    flaggedInjectionAttempt,
  };
}

/**
 * Redacts API keys, bearer tokens, and configured secrets from strings before logging or returning.
 */
export function redactSecrets(input: string): string {
  let output = input
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, "[REDACTED_GOOGLE_KEY]")
    .replace(/\bAQ\.[0-9A-Za-z._-]{16,}/g, "[REDACTED_GOOGLE_KEY]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED_TOKEN]")
    .replace(/([?&](?:key|apiKey|token|authToken)=)[^&\s]+/gi, "$1[REDACTED]");

  const secretValues = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_MAPS_API_KEY,
    process.env.DATABASE_AUTH_TOKEN,
  ];

  for (const secret of secretValues) {
    if (secret && secret.trim().length >= 6) {
      output = output.split(secret.trim()).join("[REDACTED_SECRET]");
    }
  }

  return output;
}

export class ValidationError extends Error {
  readonly status = 400;
  readonly code = "VALIDATION_ERROR";
}

export class NotFoundError extends Error {
  readonly status = 404;
  readonly code = "NOT_FOUND";
}

export class CityNotFoundError extends Error {
  readonly status = 404;
  readonly code = "CITY_NOT_FOUND";
}

export interface SafeErrorPayload {
  status: number;
  body: {
    error: string;
    code: string;
  };
}

/**
 * Converts unknown errors into clean, non-leaky HTTP JSON payloads (never exposing stack traces or API keys).
 */
export function toSafeErrorPayload(
  error: unknown,
  fallbackMessage = "An unexpected server error occurred."
): SafeErrorPayload {
  if (error instanceof CityNotFoundError) {
    return {
      status: 404,
      body: {
        error: redactSecrets(error.message),
        code: error.code,
      },
    };
  }

  if (error instanceof NotFoundError) {
    return {
      status: 404,
      body: {
        error: redactSecrets(error.message),
        code: error.code,
      },
    };
  }

  if (error instanceof ValidationError) {
    return {
      status: 400,
      body: {
        error: redactSecrets(error.message),
        code: error.code,
      },
    };
  }

  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    const pathLabel =
      firstIssue && firstIssue.path.length > 0
        ? `${firstIssue.path.join(".")}: `
        : "";
    const detail = firstIssue ? `${pathLabel}${firstIssue.message}` : "Invalid request payload.";
    return {
      status: 400,
      body: {
        error: redactSecrets(detail),
        code: "VALIDATION_ERROR",
      },
    };
  }

  return {
    status: 500,
    body: {
      error: redactSecrets(fallbackMessage),
      code: "INTERNAL_ERROR",
    },
  };
}
