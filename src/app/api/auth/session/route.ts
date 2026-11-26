import { getServerConfig } from "@/config/server.config";
import { getAuthenticatedUserFromRequest } from "@/server/auth";
import { createApiHandler, jsonOk } from "@/server/http";
import { SessionStatusResponseSchema } from "@/types/contracts";

/**
 * Returns current authenticated session status without leaking secrets.
 */
export const GET = createApiHandler<Request>(
  {
    routeName: "api-auth-session",
    fallbackErrorMessage: "Failed to read authentication session.",
  },
  async (request) => {
    const { auth } = getServerConfig();
    const user = await getAuthenticatedUserFromRequest(request);

    return jsonOk(
      SessionStatusResponseSchema.parse({
        authenticated: Boolean(user),
        user,
        googleOAuthConfigured: auth.googleOAuthConfigured,
      }),
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
);
