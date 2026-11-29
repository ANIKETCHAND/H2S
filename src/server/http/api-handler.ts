import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { toSafeErrorPayload } from "@/errors";
import { logger } from "@/server/logging/logger";
import {
  createRateLimitExceededResponse,
  getClientIp,
  type SlidingWindowRateLimiter,
} from "@/server/security/rate-limiter";
import { jsonError } from "./response";

export interface ApiHandlerOptions {
  routeName: string;
  fallbackErrorMessage: string;
  rateLimiter?: SlidingWindowRateLimiter;
}

export interface ApiRequestContext<TParams = Record<string, never>> {
  requestId: string;
  clientIp: string;
  params: TParams;
}

const MUTATING_HTTP_METHODS = new Set(["POST", "PATCH", "PUT", "DELETE"]);

function isCrossSiteMutatingRequest(request: Request): boolean {
  if (!MUTATING_HTTP_METHODS.has(request.method.toUpperCase())) {
    return false;
  }

  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    return true;
  }

  const originHeader = request.headers.get("origin")?.trim();
  if (!originHeader) {
    return false;
  }
  if (originHeader === "null") {
    return true;
  }

  try {
    const originUrl = new URL(originHeader);
    const requestUrl = new URL(request.url);
    const forwardedHost = request.headers
      .get("x-forwarded-host")
      ?.split(",")[0]
      ?.trim();
    const hostHeader = request.headers.get("host")?.trim();
    const expectedHost = (forwardedHost || hostHeader || requestUrl.host).toLowerCase();
    const forwardedProto = request.headers
      .get("x-forwarded-proto")
      ?.split(",")[0]
      ?.trim()
      .toLowerCase();
    const expectedProtocol = forwardedProto
      ? `${forwardedProto}:`
      : requestUrl.protocol.toLowerCase();

    return (
      originUrl.host.toLowerCase() !== expectedHost ||
      originUrl.protocol.toLowerCase() !== expectedProtocol
    );
  } catch {
    return true;
  }
}

/**
 * Wraps a Next.js App Router endpoint handler with unified:
 * - Request correlation ID (`X-Request-Id`)
 * - Same-origin validation on mutating requests when `Origin` / `Sec-Fetch-Site` headers are sent
 * - Optional per-IP sliding-window rate limiting (`429` + `Retry-After` + `X-RateLimit-Remaining`)
 * - Structured error logging and non-leaky HTTP error payload conversion (`toSafeErrorPayload`)
 */
export function createApiHandler<
  TRequest extends Request | undefined = Request,
  TParams = Record<string, never>,
>(
  options: ApiHandlerOptions,
  handler: (
    request: TRequest,
    context: ApiRequestContext<TParams>
  ) => Promise<NextResponse>
) {
  return async (
    request?: TRequest,
    routeContext?: { params: Promise<TParams> }
  ): Promise<NextResponse> => {
    const requestId = crypto.randomUUID().slice(0, 8);
    const clientIp = request ? getClientIp(request) : "127.0.0.1";
    let rateLimitRemaining: number | null = null;

    if (request && isCrossSiteMutatingRequest(request)) {
      logger.warn(
        options.routeName,
        `Rejected cross-site mutating request (requestId=${requestId})`
      );
      return jsonError(
        {
          status: 403,
          body: {
            error: "Cross-origin mutating requests are not allowed.",
            code: "FORBIDDEN",
          },
        },
        { "X-Request-Id": requestId }
      );
    }

    if (options.rateLimiter && request) {
      const limitResult = options.rateLimiter.check(clientIp);
      if (!limitResult.allowed) {
        const limitedResponse = createRateLimitExceededResponse(
          limitResult.retryAfterSeconds
        );
        limitedResponse.headers.set("X-Request-Id", requestId);
        return limitedResponse;
      }
      rateLimitRemaining = limitResult.remaining;
    }

    try {
      const resolvedParams = routeContext?.params
        ? await routeContext.params
        : ({} as TParams);

      const response = await handler(request as TRequest, {
        requestId,
        clientIp,
        params: resolvedParams,
      });

      response.headers.set("X-Request-Id", requestId);
      if (rateLimitRemaining !== null) {
        response.headers.set("X-RateLimit-Remaining", String(rateLimitRemaining));
      }
      return response;
    } catch (error) {
      const safe = toSafeErrorPayload(error, options.fallbackErrorMessage);
      if (safe.status >= 500) {
        logger.error(
          options.routeName,
          `Unhandled server error (requestId=${requestId})`,
          error
        );
      } else {
        logger.warn(
          options.routeName,
          `Client error ${safe.status} ${safe.body.code} (requestId=${requestId}): ${safe.body.error}`
        );
      }

      return jsonError(safe, {
        "X-Request-Id": requestId,
        ...(rateLimitRemaining !== null
          ? { "X-RateLimit-Remaining": String(rateLimitRemaining) }
          : {}),
      });
    }
  };
}
