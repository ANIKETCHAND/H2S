import { NextResponse } from "next/server";
import type { SafeErrorPayload } from "@/errors";

/**
 * Creates a standardized 200 OK JSON response.
 */
export function jsonOk<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, { status: 200, ...init });
}

/**
 * Creates a standardized 201 Created JSON response.
 */
export function jsonCreated<T>(data: T, init?: ResponseInit): NextResponse {
  return NextResponse.json(data, { status: 201, ...init });
}

/**
 * Creates a standardized error JSON response from a `SafeErrorPayload`.
 */
export function jsonError(
  payload: SafeErrorPayload,
  extraHeaders?: Record<string, string>
): NextResponse {
  const headers: Record<string, string> = { ...(extraHeaders ?? {}) };
  if (payload.body.retryAfterSeconds !== undefined) {
    headers["Retry-After"] = String(payload.body.retryAfterSeconds);
  }

  return NextResponse.json(payload.body, {
    status: payload.status,
    headers,
  });
}
