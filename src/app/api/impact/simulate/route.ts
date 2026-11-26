import { NextResponse } from "next/server";
import { simulateHouseholdImpact } from "@/domain";
import { ValidationError, toSafeErrorPayload } from "@/lib/security/sanitize";
import { ImpactSimulationInputSchema } from "@/types/contracts";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new ValidationError("Request body must be valid JSON.");
    }

    const parsed = ImpactSimulationInputSchema.parse(rawBody);
    const result = simulateHouseholdImpact(parsed);
    return NextResponse.json(result);
  } catch (error) {
    const safe = toSafeErrorPayload(error, "Failed to run household impact simulation.");
    return NextResponse.json(safe.body, { status: safe.status });
  }
}
