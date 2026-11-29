import { createProfile, listProfiles } from "@/db/repositories";
import { createApiHandler, jsonCreated, jsonOk, parseJsonBody } from "@/server/http";
import { lookupRateLimiter, mutationRateLimiter } from "@/server/security";
import { HouseholdProfileInputSchema } from "@/types/contracts";

export const GET = createApiHandler<Request | undefined>(
  {
    routeName: "api-profiles-list",
    fallbackErrorMessage: "Failed to load household profiles.",
    rateLimiter: lookupRateLimiter,
  },
  async () => {
    const profiles = await listProfiles();
    return jsonOk({ profiles });
  }
);

export const POST = createApiHandler<Request>(
  {
    routeName: "api-profiles-create",
    fallbackErrorMessage: "Failed to create household profile.",
    rateLimiter: mutationRateLimiter,
  },
  async (request) => {
    const input = await parseJsonBody(request, HouseholdProfileInputSchema);
    const profile = await createProfile(input);
    return jsonCreated({ profile });
  }
);
