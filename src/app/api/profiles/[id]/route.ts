import { NextResponse } from "next/server";
import {
  deleteProfile,
  getProfileById,
  updateProfile,
} from "@/db/repositories";
import {
  NotFoundError,
  ValidationError,
  toSafeErrorPayload,
} from "@/lib/security/sanitize";
import { HouseholdProfileInputSchema } from "@/types/contracts";

const PartialProfileSchema = HouseholdProfileInputSchema.partial();

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  _request: Request,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const profile = await getProfileById(id);
    if (!profile) {
      throw new NotFoundError(`Household profile "${id}" was not found.`);
    }
    return NextResponse.json({ profile });
  } catch (error) {
    const safe = toSafeErrorPayload(error, "Failed to load household profile.");
    return NextResponse.json(safe.body, { status: safe.status });
  }
}

export async function PATCH(
  request: Request,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new ValidationError("Request body must be valid JSON.");
    }

    const patch = PartialProfileSchema.parse(rawBody);
    if (Object.keys(patch).length === 0) {
      throw new ValidationError("At least one field must be provided for update.");
    }

    const profile = await updateProfile(id, patch);
    return NextResponse.json({ profile });
  } catch (error) {
    const safe = toSafeErrorPayload(error, "Failed to update household profile.");
    return NextResponse.json(safe.body, { status: safe.status });
  }
}

export async function DELETE(
  _request: Request,
  context: RouteContext
): Promise<NextResponse> {
  try {
    const { id } = await context.params;
    const deleted = await deleteProfile(id);
    if (!deleted) {
      throw new NotFoundError(`Household profile "${id}" was not found.`);
    }
    return NextResponse.json({ deletedId: id });
  } catch (error) {
    const safe = toSafeErrorPayload(error, "Failed to delete household profile.");
    return NextResponse.json(safe.body, { status: safe.status });
  }
}
