import { ValidationError } from "@/errors";

const CONTROL_CHARS_REGEX =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g;

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+|any\s+|the\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)/i,
  /forget\s+(all\s+|any\s+|previous\s+|prior\s+)?(instructions?|prompts?|rules?)/i,
  /disregard\s+(all\s+|previous\s+)?(instructions?|prompts?|system)/i,
  /override\s+(system|safety|all)\s+(instructions?|prompts?|rules?)/i,
  /(reveal|show|print|leak|dump|repeat)\s+(your\s+)?(system\s+prompt|hidden\s+instructions?|api\s+keys?|secrets?|env)/i,
  /<\|?\s*(system|im_start|im_end|assistant)\s*\|?>/i,
  /\[\/?\s*INST\s*\]/i,
  /you\s+are\s+now\s+(in\s+developer\s+mode|DAN|unfiltered)/i,
];

export interface SanitizedPromptResult {
  cleaned: string;
  flaggedInjectionAttempt: boolean;
}

/**
 * Strips ASCII control characters and zero-width / bidirectional override characters.
 */
export function stripControlChars(value: string): string {
  return value.replace(CONTROL_CHARS_REGEX, "");
}

/**
 * Normalizes and validates a city query string before external geocoding.
 * @throws {ValidationError} When the city query is empty, too long, or contains unsafe characters.
 */
export function sanitizeCityQuery(raw: string): string {
  const cleaned = stripControlChars(raw)
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length === 0 || cleaned.length > 120) {
    throw new ValidationError("City name must be between 1 and 120 characters.");
  }

  if (/[<>{};\\]/.test(cleaned)) {
    throw new ValidationError("City name contains unsupported characters.");
  }

  return cleaned;
}

/**
 * Sanitizes untrusted user text for LLM prompts and flags injection attempts.
 */
export function sanitizeUserPromptInput(
  raw: string,
  maxLength = 2000
): SanitizedPromptResult {
  const cleaned = stripControlChars(raw)
    .normalize("NFKC")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, maxLength);

  const normalizedForMatch = cleaned.replace(/\s+/g, " ");
  const flaggedInjectionAttempt = PROMPT_INJECTION_PATTERNS.some((pattern) =>
    pattern.test(normalizedForMatch)
  );

  return {
    cleaned,
    flaggedInjectionAttempt,
  };
}

/**
 * Wraps user-supplied text in explicit XML-style delimiters so it cannot break out
 * into system instructions.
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
