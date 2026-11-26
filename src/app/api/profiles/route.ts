import { NextResponse } from "next/server";
import { createProfile, listProfiles } from "@/db/repositories";
import { ValidationError, toSafeErrorPayload } from "@/lib/security/sanitize";
import { HouseholdProfileInputSchema } from "@/types/contracts";

export async function GET(): Promise<NextResponse> {
  try {
    const profiles = await listProfiles();
    return NextResponse.json({ profiles });
  } catch (error) {
    const safe = toSafeErrorPayload(error, "Failed to load household profiles.");
    return NextResponse.json(safe.body, { status: safe.status });
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new ValidationError("Request body must be valid JSON.");
    }

    const input = HouseholdProfileInputSchema.parse(rawBody);
    const profile = await createProfile(input);
    return NextResponse.json({ profile }, { status: 201 });
  } catch (error) {
    const safe = toSafeErrorPayload(error, "Failed to create household profile.");
    return NextResponse.json(safe.body, { status: safe.status });
  }
}
