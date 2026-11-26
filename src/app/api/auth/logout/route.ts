import { clearOAuthStateCookie, clearSessionCookie } from "@/server/auth";
import { createApiHandler, jsonOk } from "@/server/http";

/**
 * Clears the signed `vayuguard_session` cookie and any pending OAuth state cookie.
 */
export const POST = createApiHandler<Request>(
  {
    routeName: "api-auth-logout",
    fallbackErrorMessage: "Failed to sign out cleanly.",
  },
  async (request) => {
    const response = jsonOk(
      { ok: true },
      { headers: { "Cache-Control": "no-store" } }
    );
    clearSessionCookie(response, request);
    clearOAuthStateCookie(response, request);
    return response;
  }
);
