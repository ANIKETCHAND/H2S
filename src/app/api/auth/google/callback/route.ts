import { NextResponse, type NextRequest } from "next/server";
import { getServerConfig } from "@/config/server.config";
import { upsertGoogleUser } from "@/db/repositories";
import { toSafeErrorPayload, ValidationError } from "@/errors";
import {
  clearOAuthStateCookie,
  createSessionToken,
  exchangeGoogleCodeForUserInfo,
  readCookieFromRequest,
  resolveRequestOrigin,
  setSessionCookie,
  timingSafeEqualStrings,
  verifyOAuthStateToken,
} from "@/server/auth";
import { createApiHandler, jsonError } from "@/server/http";

/**
 * Handles Google OAuth 2.0 callback: verifies CSRF state & PKCE cookie, exchanges the
 * authorization code for tokens, fetches OIDC userinfo, upserts the user in SQLite,
 * sets an `HttpOnly` signed session cookie, and redirects to the validated destination.
 */
export const GET = createApiHandler<NextRequest>(
  {
    routeName: "api-auth-google-callback",
    fallbackErrorMessage: "Failed to complete Google sign-in.",
  },
  async (request) => {
    const { auth } = getServerConfig();
    const origin = resolveRequestOrigin(request);
    const searchParams = request.nextUrl.searchParams;
    const oauthError = searchParams.get("error")?.trim();

    if (oauthError) {
      const errorRedirect = new URL(
        `/?authError=${encodeURIComponent(oauthError)}`,
        origin
      );
      const response = NextResponse.redirect(errorRedirect, {
        status: 302,
        headers: { "Cache-Control": "no-store" },
      });
      clearOAuthStateCookie(response, request);
      return response;
    }

    const code = searchParams.get("code")?.trim() ?? "";
    const returnedState = searchParams.get("state")?.trim() ?? "";
    const rawStateCookie = readCookieFromRequest(request, auth.oauthStateCookieName);
    const verifiedState = verifyOAuthStateToken(rawStateCookie);

    if (
      !code ||
      !returnedState ||
      !verifiedState ||
      !timingSafeEqualStrings(returnedState, verifiedState.state)
    ) {
      const response = jsonError(
        toSafeErrorPayload(
          new ValidationError("Invalid or expired OAuth state parameter.")
        ),
        { "Cache-Control": "no-store" }
      );
      clearOAuthStateCookie(response, request);
      return response;
    }

    const redirectUri = `${origin}/api/auth/google/callback`;
    const googleUser = await exchangeGoogleCodeForUserInfo({
      code,
      codeVerifier: verifiedState.codeVerifier,
      redirectUri,
    });

    const user = await upsertGoogleUser(googleUser);
    const sessionToken = createSessionToken(user.id, "google");

    const successRedirect = new URL(verifiedState.redirectTo, origin);
    const response = NextResponse.redirect(successRedirect, {
      status: 302,
      headers: { "Cache-Control": "no-store" },
    });
    setSessionCookie(response, request, sessionToken);
    clearOAuthStateCookie(response, request);
    return response;
  }
);
