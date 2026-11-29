import { clearSessionCookie } from "@/server/auth";
import { createApiHandler, jsonOk } from "@/server/http";

/**
 * Clears the signed `vayuguard_session` cookie cleanly.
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
    return response;
  }
);
