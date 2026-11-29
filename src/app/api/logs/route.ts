import type { NextRequest } from "next/server";
import {
  createActionLog,
  deleteActionLog,
  getCommunitySummary,
} from "@/db/repositories";
import { ValidationError } from "@/errors";
import { createApiHandler, jsonCreated, jsonOk, parseJsonBody } from "@/server/http";
import { lookupRateLimiter, mutationRateLimiter } from "@/server/security";
import { ActionLogInputSchema } from "@/types/contracts";

export const GET = createApiHandler<Request | undefined>(
  {
    routeName: "api-logs-list",
    fallbackErrorMessage: "Failed to load community action logs.",
    rateLimiter: lookupRateLimiter,
  },
  async () => {
    const summary = await getCommunitySummary();
    return jsonOk({ summary });
  }
);

export const POST = createApiHandler<Request>(
  {
    routeName: "api-logs-create",
    fallbackErrorMessage: "Failed to save action log.",
    rateLimiter: mutationRateLimiter,
  },
  async (request) => {
    const parsed = await parseJsonBody(request, ActionLogInputSchema);
    const result = await createActionLog(parsed);
    return jsonCreated(result);
  }
);

export const DELETE = createApiHandler<NextRequest>(
  {
    routeName: "api-logs-delete",
    fallbackErrorMessage: "Failed to delete action log.",
    rateLimiter: mutationRateLimiter,
  },
  async (request) => {
    const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
    if (!id || id.length > 128) {
      throw new ValidationError("Query parameter 'id' must be 1–128 characters.");
    }

    const result = await deleteActionLog(id);
    return jsonOk(result);
  }
);
