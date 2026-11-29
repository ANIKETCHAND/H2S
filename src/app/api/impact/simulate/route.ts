import { simulateHouseholdImpact } from "@/domain";
import { createApiHandler, jsonOk, parseJsonBody } from "@/server/http";
import { lookupRateLimiter } from "@/server/security";
import { ImpactSimulationInputSchema } from "@/types/contracts";

export const POST = createApiHandler<Request>(
  {
    routeName: "api-impact-simulate",
    fallbackErrorMessage: "Failed to run household impact simulation.",
    rateLimiter: lookupRateLimiter,
  },
  async (request) => {
    const parsed = await parseJsonBody(request, ImpactSimulationInputSchema);
    const result = simulateHouseholdImpact(parsed);
    return jsonOk(result);
  }
);
