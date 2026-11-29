import type { NextRequest } from "next/server";
import { INFRASTRUCTURE_CONFIG } from "@/config/server.config";
import {
  getLatestRoutinePlan,
  getProfileById,
  listChatMessages,
} from "@/db/repositories";
import { NotFoundError, ValidationError } from "@/errors";
import { generateAndSaveSmogPlan } from "@/lib/services/plan-service";
import { createApiHandler, jsonOk, parseJsonBody } from "@/server/http";
import { lookupRateLimiter, planGenerationRateLimiter } from "@/server/security";
import { GenerateRoutineRequestSchema } from "@/types/contracts";

export const GET = createApiHandler<NextRequest>(
  {
    routeName: "api-routines-get",
    fallbackErrorMessage: "Failed to load routine plan and chat history.",
    rateLimiter: lookupRateLimiter,
  },
  async (request) => {
    const profileId = request.nextUrl.searchParams.get("profileId")?.trim() ?? "";
    if (!profileId || profileId.length > 128) {
      throw new ValidationError("Query parameter 'profileId' must be 1–128 characters.");
    }

    const profile = await getProfileById(profileId);
    if (!profile) {
      throw new NotFoundError(`Household profile "${profileId}" was not found.`);
    }

    const [plan, history] = await Promise.all([
      getLatestRoutinePlan(profileId),
      listChatMessages(profileId, INFRASTRUCTURE_CONFIG.defaultChatHistoryLimit),
    ]);

    return jsonOk({ plan, history });
  }
);

export const POST = createApiHandler<Request>(
  {
    routeName: "api-routines-generate",
    fallbackErrorMessage: "Failed to generate smog action plan.",
    rateLimiter: planGenerationRateLimiter,
  },
  async (request) => {
    const parsed = await parseJsonBody(request, GenerateRoutineRequestSchema);
    const result = await generateAndSaveSmogPlan(parsed);
    return jsonOk(result);
  }
);
