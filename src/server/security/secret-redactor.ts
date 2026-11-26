import { getConfiguredSecrets } from "@/config/env";

/**
 * Redacts Google API keys, Bearer tokens, URL query secrets, and any configured
 * runtime secrets from strings before logging or returning client responses.
 */
export function redactSecrets(input: string): string {
  let output = input
    .replace(/AIza[0-9A-Za-z_-]{16,}/g, "[REDACTED_GOOGLE_KEY]")
    .replace(/\bAQ\.[0-9A-Za-z._-]{16,}/g, "[REDACTED_GOOGLE_KEY]")
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED_TOKEN]")
    .replace(
      /([?&](?:key|apiKey|token|authToken|client_secret|access_token|refresh_token)=)[^&\s]+/gi,
      "$1[REDACTED]"
    );

  for (const secret of getConfiguredSecrets()) {
    output = output.split(secret).join("[REDACTED_SECRET]");
  }

  return output;
}
