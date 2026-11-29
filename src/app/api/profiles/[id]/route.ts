import {
  deleteProfile,
  getProfileById,
  updateProfile,
} from "@/db/repositories";
import { NotFoundError, ValidationError } from "@/errors";
import { createApiHandler, jsonOk, parseJsonBody } from "@/server/http";
import { lookupRateLimiter, mutationRateLimiter } from "@/server/security";
import { HouseholdProfileInputSchema } from "@/types/contracts";

const PartialProfileSchema = HouseholdProfileInputSchema.partial();

export const GET = createApiHandler<Request, { id: string }>(
  {
    routeName: "api-profile-get",
    fallbackErrorMessage: "Failed to load household profile.",
    rateLimiter: lookupRateLimiter,
  },
  async (_request, { params }) => {
    const profile = await getProfileById(params.id);
    if (!profile) {
      throw new NotFoundError(`Household profile "${params.id}" was not found.`);
    }
    return jsonOk({ profile });
  }
);

export const PATCH = createApiHandler<Request, { id: string }>(
  {
    routeName: "api-profile-update",
    fallbackErrorMessage: "Failed to update household profile.",
    rateLimiter: mutationRateLimiter,
  },
  async (request, { params }) => {
    const patch = await parseJsonBody(request, PartialProfileSchema);
    if (Object.keys(patch).length === 0) {
      throw new ValidationError("At least one field must be provided for update.");
    }

    const profile = await updateProfile(params.id, patch);
    return jsonOk({ profile });
  }
);

export const DELETE = createApiHandler<Request, { id: string }>(
  {
    routeName: "api-profile-delete",
    fallbackErrorMessage: "Failed to delete household profile.",
    rateLimiter: mutationRateLimiter,
  },
  async (_request, { params }) => {
    const deleted = await deleteProfile(params.id);
    if (!deleted) {
      throw new NotFoundError(`Household profile "${params.id}" was not found.`);
    }
    return jsonOk({ deletedId: params.id });
  }
);
