import { redactSecrets } from "@/server/security/secret-redactor";

/**
 * Structured, secret-redacting server logger that prevents accidental leaking
 * of API keys, tokens, or raw credentials in server diagnostics.
 */
export const logger = {
  info(scope: string, message: string): void {
    console.info(`[VayuGuard][${scope}] ${redactSecrets(message)}`);
  },

  warn(scope: string, message: string, error?: unknown): void {
    const detail = error instanceof Error ? `: ${error.message}` : "";
    console.warn(`[VayuGuard][${scope}] ${redactSecrets(`${message}${detail}`)}`);
  },

  error(scope: string, message: string, error?: unknown): void {
    const detail = error instanceof Error ? `: ${error.message}` : "";
    console.error(`[VayuGuard][${scope}] ${redactSecrets(`${message}${detail}`)}`);
  },
};
