import crypto from "node:crypto";
import type { NextResponse } from "next/server";
import { getServerConfig } from "@/config/server.config";
import { getUserById } from "@/db/repositories";
import { logger } from "@/server/logging/logger";
import { stripControlChars } from "@/server/security/input-sanitizer";
import {
  AuthProviderSchema,
  type AuthProvider,
  type UserSession,
} from "@/types/contracts";

export interface SessionTokenPayload {
  sub: string;
  provider: AuthProvider;
  iat: number;
  exp: number;
}

export interface OAuthStateTokenPayload {
  state: string;
  codeVerifier: string;
  redirectTo: string;
  exp: number;
}

const globalForAuth = globalThis as typeof globalThis & {
  __vayuGuardEphemeralAuthSecret?: Buffer;
  __vayuGuardWarnedMissingAuthSecret?: boolean;
};

function getSessionSigningKey(): Buffer {
  const { auth, env } = getServerConfig();
  if (auth.authSecret) {
    return crypto.createHash("sha256").update(auth.authSecret).digest();
  }
  if (auth.googleClientSecret) {
    return crypto
      .createHmac("sha256", auth.googleClientSecret)
      .update("vayuguard-session-signing-key")
      .digest();
  }

  if (!globalForAuth.__vayuGuardEphemeralAuthSecret) {
    globalForAuth.__vayuGuardEphemeralAuthSecret = crypto.randomBytes(32);
    if (env.isProduction && !globalForAuth.__vayuGuardWarnedMissingAuthSecret) {
      globalForAuth.__vayuGuardWarnedMissingAuthSecret = true;
      logger.warn(
        "auth-session",
        "AUTH_SECRET is unset; using ephemeral process-scoped CSPRNG session signing key."
      );
    }
  }
  return globalForAuth.__vayuGuardEphemeralAuthSecret;
}

function signPayload(payload: object): string {
  const encodedPayload = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", getSessionSigningKey())
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

function verifySignedPayload<T>(
  token: string | undefined | null,
  validate: (raw: unknown) => T | null
): T | null {
  if (!token || typeof token !== "string") {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }

  const [encodedPayload, providedSignature] = parts;
  if (!encodedPayload || !providedSignature) {
    return null;
  }

  const expectedSignature = crypto
    .createHmac("sha256", getSessionSigningKey())
    .update(encodedPayload)
    .digest();

  let providedBuffer: Buffer;
  try {
    providedBuffer = Buffer.from(providedSignature, "base64url");
  } catch {
    return null;
  }

  if (
    providedBuffer.length !== expectedSignature.length ||
    !crypto.timingSafeEqual(providedBuffer, expectedSignature)
  ) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    );
    return validate(parsed);
  } catch {
    return null;
  }
}

/**
 * Creates a compact HMAC-SHA256 signed session cookie value for `vayuguard_session`.
 */
export function createSessionToken(userId: string, provider: AuthProvider): string {
  const { auth } = getServerConfig();
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionTokenPayload = {
    sub: userId,
    provider,
    iat: nowSec,
    exp: nowSec + auth.sessionMaxAgeSeconds,
  };
  return signPayload(payload);
}

/**
 * Verifies the signature and expiry of a `vayuguard_session` token in constant time.
 */
export function verifySessionToken(
  token: string | undefined | null
): SessionTokenPayload | null {
  return verifySignedPayload(token, (raw) => {
    if (!raw || typeof raw !== "object") return null;
    const rec = raw as Record<string, unknown>;
    const providerParsed = AuthProviderSchema.safeParse(rec.provider);
    if (
      typeof rec.sub !== "string" ||
      rec.sub.length === 0 ||
      !providerParsed.success ||
      typeof rec.iat !== "number" ||
      typeof rec.exp !== "number"
    ) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (rec.exp <= nowSec) {
      return null;
    }

    return {
      sub: rec.sub,
      provider: providerParsed.data,
      iat: rec.iat,
      exp: rec.exp,
    };
  });
}

/**
 * Seals OAuth CSRF `state`, PKCE `codeVerifier`, and safe redirect path inside an HMAC-signed token.
 */
export function createOAuthStateToken(params: {
  state: string;
  codeVerifier: string;
  redirectTo: string;
}): string {
  const { auth } = getServerConfig();
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: OAuthStateTokenPayload = {
    state: params.state,
    codeVerifier: params.codeVerifier,
    redirectTo: sanitizeRedirectPath(params.redirectTo),
    exp: nowSec + auth.oauthStateMaxAgeSeconds,
  };
  return signPayload(payload);
}

/**
 * Verifies an HMAC-signed OAuth state cookie token.
 */
export function verifyOAuthStateToken(
  token: string | undefined | null
): OAuthStateTokenPayload | null {
  return verifySignedPayload(token, (raw) => {
    if (!raw || typeof raw !== "object") return null;
    const rec = raw as Record<string, unknown>;
    if (
      typeof rec.state !== "string" ||
      rec.state.length === 0 ||
      typeof rec.codeVerifier !== "string" ||
      rec.codeVerifier.length === 0 ||
      typeof rec.redirectTo !== "string" ||
      typeof rec.exp !== "number"
    ) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (rec.exp <= nowSec) {
      return null;
    }

    return {
      state: rec.state,
      codeVerifier: rec.codeVerifier,
      redirectTo: sanitizeRedirectPath(rec.redirectTo),
      exp: rec.exp,
    };
  });
}

/**
 * Prevents open redirects by allowing only local relative paths starting with a single `/`.
 */
export function sanitizeRedirectPath(
  raw: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!raw) return fallback;
  const trimmed = stripControlChars(raw).trim();
  if (!trimmed.startsWith("/")) {
    return fallback;
  }
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\") || trimmed.includes("://")) {
    return fallback;
  }
  return trimmed;
}

/**
 * Determines whether the request arrived over HTTPS so cookies stay usable on local HTTP `next start`.
 */
export function isHttpsRequest(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    const first = forwardedProto.split(",")[0]?.trim().toLowerCase();
    return first === "https";
  }
  return request.url.startsWith("https://");
}

/**
 * Reads a named cookie from `NextRequest.cookies` or raw `Cookie` header safely.
 */
export function readCookieFromRequest(
  request: Request,
  cookieName: string
): string | undefined {
  const maybeNextReq = request as Request & {
    cookies?: { get(name: string): { value: string } | undefined };
  };
  const direct = maybeNextReq.cookies?.get?.(cookieName)?.value;
  if (direct !== undefined) {
    return direct;
  }

  const header = request.headers.get("cookie");
  if (!header) return undefined;

  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    if (name === cookieName) {
      const value = part.slice(idx + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return undefined;
}

export function setSessionCookie(
  response: NextResponse,
  request: Request,
  token: string
): void {
  const { auth } = getServerConfig();
  response.cookies.set(auth.sessionCookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isHttpsRequest(request),
    maxAge: auth.sessionMaxAgeSeconds,
  });
}

export function clearSessionCookie(response: NextResponse, request: Request): void {
  const { auth } = getServerConfig();
  response.cookies.set(auth.sessionCookieName, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isHttpsRequest(request),
    maxAge: 0,
  });
}

export function setOAuthStateCookie(
  response: NextResponse,
  request: Request,
  token: string
): void {
  const { auth } = getServerConfig();
  response.cookies.set(auth.oauthStateCookieName, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isHttpsRequest(request),
    maxAge: auth.oauthStateMaxAgeSeconds,
  });
}

export function clearOAuthStateCookie(response: NextResponse, request: Request): void {
  const { auth } = getServerConfig();
  response.cookies.set(auth.oauthStateCookieName, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: isHttpsRequest(request),
    maxAge: 0,
  });
}

/**
 * Verifies the incoming session cookie and loads the corresponding user record from SQLite.
 */
export async function getAuthenticatedUserFromRequest(
  request: Request
): Promise<UserSession | null> {
  const { auth } = getServerConfig();
  const rawToken = readCookieFromRequest(request, auth.sessionCookieName);
  const verified = verifySessionToken(rawToken);
  if (!verified) {
    return null;
  }
  return getUserById(verified.sub);
}
