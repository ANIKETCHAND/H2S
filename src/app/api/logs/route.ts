import type { NextRequest } from "next/server";
import {
  createActionLog,
  deleteActionLog,
  getCommunitySummary,
} from "@/db/repositories";
import { ValidationError } from "@/errors";
import { createApiHandler, jsonCreated, jsonOk, parseJsonBody } from "@/server/http";
import { mutationRateLimiter } from "@/server/security";
import { ActionLogInputSchema } from "@/types/contracts";

export const GET = createApiHandler<Request | undefined>(
  {
    routeName: "api-logs-list",
    fallbackErrorMessage: "Failed to load community action logs.",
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
    if (!id) {
      throw new ValidationError("Query parameter 'id' is required.");
    }

    const result = await deleteActionLog(id);
    return jsonOk(result);
  }
);
