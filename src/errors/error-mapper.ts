import { ZodError } from "zod";
import { redactSecrets } from "@/server/security/secret-redactor";
import { AppError } from "./app-error";

export interface SafeErrorPayload {
  status: number;
  body: {
    error: string;
    code: string;
    retryAfterSeconds?: number;
  };
}

/**
 * Converts unknown runtime exceptions into non-leaky, secret-redacted HTTP JSON error payloads.
 * Internal errors never expose stack traces, filesystem paths, or SQLite details to clients.
 */
export function toSafeErrorPayload(
  error: unknown,
  fallbackMessage = "An unexpected server error occurred."
): SafeErrorPayload {
  if (error instanceof AppError) {
    return {
      status: error.status,
      body: {
        error:
          error.status >= 500
            ? redactSecrets(fallbackMessage)
            : redactSecrets(error.message),
        code: error.code,
        ...(error.retryAfterSeconds !== undefined
          ? { retryAfterSeconds: error.retryAfterSeconds }
          : {}),
      },
    };
  }

  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    const pathLabel =
      firstIssue && firstIssue.path.length > 0
        ? `${firstIssue.path.join(".")}: `
        : "";
    const detail = firstIssue
      ? `${pathLabel}${firstIssue.message}`
      : "Invalid request payload.";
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
