import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  getLatestRoutinePlan,
  getProfileById,
  listChatMessages,
} from "@/db/repositories";
import {
  createRateLimitExceededResponse,
  getClientIp,
  planGenerationRateLimiter,
} from "@/lib/security/rate-limit";
import {
  NotFoundError,
  ValidationError,
  toSafeErrorPayload,
} from "@/lib/security/sanitize";
import { generateAndSaveSmogPlan } from "@/lib/services/plan-service";
import { AqiStandardSchema } from "@/types/contracts";

const GenerateRoutineRequestSchema = z
  .object({
    profileId: z.string().trim().min(1),
    standard: AqiStandardSchema.optional(),
    city: z.string().trim().min(1).max(120).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lon: z.number().min(-180).max(180).optional(),
  })
  .refine(
    (val) =>
      (val.lat === undefined && val.lon === undefined) ||
      (val.lat !== undefined && val.lon !== undefined),
    {
      message: "Both lat and lon must be provided together.",
    }
  );

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const profileId = request.nextUrl.searchParams.get("profileId")?.trim() ?? "";
    if (!profileId) {
      throw new ValidationError("Query parameter 'profileId' is required.");
    }

    const profile = await getProfileById(profileId);
    if (!profile) {
      throw new NotFoundError(`Household profile "${profileId}" was not found.`);
    }

    const [plan, history] = await Promise.all([
      getLatestRoutinePlan(profileId),
      listChatMessages(profileId, 30),
    ]);

    return NextResponse.json({ plan, history });
  } catch (error) {
    const safe = toSafeErrorPayload(error, "Failed to load routine plan and chat history.");
    return NextResponse.json(safe.body, { status: safe.status });
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const ip = getClientIp(request);
    const limitResult = planGenerationRateLimiter.check(ip);
    if (!limitResult.allowed) {
      return createRateLimitExceededResponse(limitResult.retryAfterSeconds);
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new ValidationError("Request body must be valid JSON.");
    }

    const parsed = GenerateRoutineRequestSchema.parse(rawBody);
    const result = await generateAndSaveSmogPlan(parsed);
    return NextResponse.json(result);
  } catch (error) {
    const safe = toSafeErrorPayload(error, "Failed to generate smog action plan.");
    return NextResponse.json(safe.body, { status: safe.status });
  }
}
