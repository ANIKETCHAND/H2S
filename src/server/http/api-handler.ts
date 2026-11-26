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

/**
 * Wraps a Next.js App Router endpoint handler with unified:
 * - Request correlation ID (`X-Request-Id`)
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
