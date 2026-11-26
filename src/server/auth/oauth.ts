import crypto from "node:crypto";
import { z } from "zod";
import { getServerConfig } from "@/config/server.config";
import { ExternalServiceError } from "@/errors";

const GoogleTokenResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().optional(),
  expires_in: z.number().optional(),
});

const GoogleUserInfoSchema = z.object({
  sub: z.string().min(1),
  email: z.string().email().optional(),
  name: z.string().trim().min(1).optional(),
  picture: z.string().url().optional(),
});

export interface PkcePair {
  codeVerifier: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
}

/**
 * Generates an RFC 7636 PKCE verifier and SHA-256 `S256` challenge pair.
 */
export function generatePkcePair(): PkcePair {
  const codeVerifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto
    .createHash("sha256")
    .update(codeVerifier)
    .digest("base64url");
  return {
    codeVerifier,
    codeChallenge,
    codeChallengeMethod: "S256",
  };
}

/**
 * Generates an unpredictable CSRF state parameter for OAuth 2.0 authorization requests.
 */
export function generateOAuthState(): string {
  return crypto.randomBytes(24).toString("base64url");
}

/**
 * Compares two strings in constant time to prevent timing side-channels on OAuth state validation.
 */
export function timingSafeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Resolves the canonical request origin honoring reverse-proxy `x-forwarded-*` headers.
 */
export function resolveRequestOrigin(request: Request): string {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();
  if (forwardedHost) {
    const proto = forwardedProto || (request.url.startsWith("https://") ? "https" : "http");
    return `${proto}://${forwardedHost}`;
  }
  return new URL(request.url).origin;
}

/**
 * Builds the Google OAuth 2.0 Authorization Code + PKCE redirect URL.
 */
export function buildGoogleAuthRedirectUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}): string {
  const { urls } = getServerConfig();
  const search = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state: params.state,
    code_challenge: params.codeChallenge,
    code_challenge_method: "S256",
    access_type: "online",
    prompt: "select_account",
  });
  return `${urls.googleOAuthAuthorize}?${search.toString()}`;
}

/**
 * Exchanges a Google authorization code + PKCE `code_verifier` for tokens and fetches OIDC userinfo.
 */
export async function exchangeGoogleCodeForUserInfo(params: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<{
  googleSub: string;
  email?: string;
  name: string;
  avatarUrl?: string;
}> {
  const { auth, airQuality, urls } = getServerConfig();
  if (!auth.googleClientId || !auth.googleClientSecret) {
    throw new ExternalServiceError("Google OAuth client credentials are not configured.");
  }

  const formBody = new URLSearchParams({
    code: params.code,
    client_id: auth.googleClientId,
    client_secret: auth.googleClientSecret,
    redirect_uri: params.redirectUri,
    code_verifier: params.codeVerifier,
    grant_type: "authorization_code",
  });

  const tokenRes = await fetch(urls.googleOAuthToken, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: formBody.toString(),
    signal: AbortSignal.timeout(airQuality.fetchTimeoutMs),
  });

  if (!tokenRes.ok) {
    throw new ExternalServiceError(
      `Google token exchange failed with HTTP ${tokenRes.status}.`
    );
  }

  const tokenJson = GoogleTokenResponseSchema.parse(await tokenRes.json());

  const userInfoRes = await fetch(urls.googleOAuthUserInfo, {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
    signal: AbortSignal.timeout(airQuality.fetchTimeoutMs),
  });

  if (!userInfoRes.ok) {
    throw new ExternalServiceError(
      `Google userinfo lookup failed with HTTP ${userInfoRes.status}.`
    );
  }

  const userInfo = GoogleUserInfoSchema.parse(await userInfoRes.json());
  return {
    googleSub: userInfo.sub,
    email: userInfo.email,
    name: userInfo.name ?? userInfo.email?.split("@")[0] ?? "VayuGuard User",
    avatarUrl: userInfo.picture,
  };
}
