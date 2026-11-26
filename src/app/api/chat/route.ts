import { NextResponse } from "next/server";
import {
  chatRateLimiter,
  createRateLimitExceededResponse,
  getClientIp,
} from "@/lib/security/rate-limit";
import { ValidationError, toSafeErrorPayload } from "@/lib/security/sanitize";
import { handleChatTurn } from "@/lib/services/chat-service";
import { ChatRequestSchema } from "@/types/contracts";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const ip = getClientIp(request);
    const limitResult = chatRateLimiter.check(ip);
    if (!limitResult.allowed) {
      return createRateLimitExceededResponse(limitResult.retryAfterSeconds);
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new ValidationError("Request body must be valid JSON.");
    }

    const parsed = ChatRequestSchema.parse(rawBody);
    const result = await handleChatTurn(parsed);
    return NextResponse.json(result);
  } catch (error) {
    const safe = toSafeErrorPayload(error, "Failed to process chat message.");
    return NextResponse.json(safe.body, { status: safe.status });
  }
}
