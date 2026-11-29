import { NextResponse } from "next/server";
import { getServerConfig } from "@/config/server.config";
import { RateLimitError } from "@/errors";

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  name: string;
  maxBuckets?: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Sliding-window per-IP rate limiter for AI and compute-intensive endpoints.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly resolveOptions: () => RateLimiterOptions;
  readonly name: string;

  constructor(options: RateLimiterOptions | (() => RateLimiterOptions)) {
    this.resolveOptions = typeof options === "function" ? options : () => options;
    this.name = this.resolveOptions().name;
  }

  check(key: string, nowMs = Date.now()): RateLimitResult {
    const { windowMs, maxRequests, maxBuckets = 1000 } = this.resolveOptions();
    const cutoff = nowMs - windowMs;
    const existing = this.buckets.get(key) ?? [];
    const active = existing.filter((ts) => ts > cutoff);

    if (active.length >= maxRequests) {
      const oldest = active[0] ?? nowMs;
      const retryAfterMs = Math.max(1000, oldest + windowMs - nowMs);
      this.buckets.delete(key);
      this.buckets.set(key, active);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }

    active.push(nowMs);
    this.buckets.delete(key);
    this.buckets.set(key, active);

    if (this.buckets.size > maxBuckets) {
      for (const [bucketKey, timestamps] of this.buckets.entries()) {
        if (!timestamps.some((ts) => ts > cutoff)) {
          this.buckets.delete(bucketKey);
        }
      }
      while (this.buckets.size > maxBuckets) {
        const oldestKey = this.buckets.keys().next().value;
        if (oldestKey === undefined) break;
        this.buckets.delete(oldestKey);
      }
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - active.length),
      retryAfterSeconds: 0,
    };
  }

  reset(): void {
    this.buckets.clear();
  }
}

export function createRateLimiter(options: RateLimiterOptions): SlidingWindowRateLimiter {
  return new SlidingWindowRateLimiter(options);
}

export const planGenerationRateLimiter = new SlidingWindowRateLimiter(() => {
  const { rateLimits } = getServerConfig();
  return {
    name: "routine-generate",
    windowMs: rateLimits.windowMs,
    maxRequests: rateLimits.planMaxRequests,
    maxBuckets: rateLimits.maxBuckets,
  };
});

export const chatRateLimiter = new SlidingWindowRateLimiter(() => {
  const { rateLimits } = getServerConfig();
  return {
    name: "chat",
    windowMs: rateLimits.windowMs,
    maxRequests: rateLimits.chatMaxRequests,
    maxBuckets: rateLimits.maxBuckets,
  };
});

export const mutationRateLimiter = new SlidingWindowRateLimiter(() => {
  const { rateLimits } = getServerConfig();
  return {
    name: "api-mutation",
    windowMs: rateLimits.windowMs,
    maxRequests: 60,
    maxBuckets: rateLimits.maxBuckets,
  };
});

export const lookupRateLimiter = new SlidingWindowRateLimiter(() => {
  const { rateLimits } = getServerConfig();
  return {
    name: "api-lookup",
    windowMs: rateLimits.windowMs,
    maxRequests: 120,
    maxBuckets: rateLimits.maxBuckets,
  };
});

export function getClientIp(request: Request): string {
  const vercelForwarded = request.headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = vercelForwarded.split(",")[0]?.trim();
    if (first && first.length > 0) {
      return first;
    }
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp && realIp.length > 0) {
    return realIp;
  }

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first && first.length > 0) {
      return first;
    }
  }

  return "127.0.0.1";
}

export function createRateLimitExceededResponse(retryAfterSeconds: number): NextResponse {
  const err = new RateLimitError(retryAfterSeconds);
  return NextResponse.json(
    {
      error: err.message,
      code: err.code,
      retryAfterSeconds,
    },
    {
      status: 429,
      headers: {
        "Retry-After": String(retryAfterSeconds),
      },
    }
  );
}

export function resetRateLimitersForTests(): void {
  planGenerationRateLimiter.reset();
  chatRateLimiter.reset();
  mutationRateLimiter.reset();
  lookupRateLimiter.reset();
}
