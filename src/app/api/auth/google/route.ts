import { NextResponse, type NextRequest } from "next/server";
import { getServerConfig } from "@/config/server.config";
import {
  buildGoogleAuthRedirectUrl,
  createOAuthStateToken,
  generateOAuthState,
  generatePkcePair,
  resolveRequestOrigin,
  sanitizeRedirectPath,
  setOAuthStateCookie,
} from "@/server/auth";
import { createApiHandler } from "@/server/http";

/**
 * Initiates Google OAuth 2.0 Authorization Code + PKCE sign-in, or returns
 * structured setup guidance (`501`) when OAuth credentials are not configured.
 */
export const GET = createApiHandler<NextRequest>(
  {
    routeName: "api-auth-google-start",
    fallbackErrorMessage: "Failed to initialize Google sign-in.",
  },
  async (request) => {
    const { auth } = getServerConfig();

    if (!auth.googleOAuthConfigured || !auth.googleClientId) {
      return NextResponse.json(
        {
          error:
            "Google OAuth 2.0 is not configured on this server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or use Demo Sign-In via POST /api/auth/demo.",
          code: "OAUTH_NOT_CONFIGURED",
          setupSteps: [
            "Create an OAuth 2.0 Web Client ID in Google Cloud Console.",
            "Add <origin>/api/auth/google/callback as an authorized redirect URI.",
            "Configure GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and AUTH_SECRET in .env.local.",
          ],
        },
        {
          status: 501,
          headers: { "Cache-Control": "no-store" },
        }
      );
    }

    const rawRedirect =
      request.nextUrl.searchParams.get("redirectTo") ??
      request.nextUrl.searchParams.get("next");
    const redirectTo = sanitizeRedirectPath(rawRedirect, "/dashboard");
    const state = generateOAuthState();
    const pkce = generatePkcePair();
    const stateToken = createOAuthStateToken({
      state,
      codeVerifier: pkce.codeVerifier,
      redirectTo,
    });

    const redirectUri = `${resolveRequestOrigin(request)}/api/auth/google/callback`;
    const authUrl = buildGoogleAuthRedirectUrl({
      clientId: auth.googleClientId,
      redirectUri,
      state,
      codeChallenge: pkce.codeChallenge,
    });

    const response = NextResponse.redirect(authUrl, {
      status: 302,
      headers: { "Cache-Control": "no-store" },
    });
    setOAuthStateCookie(response, request, stateToken);
    return response;
  }
);
