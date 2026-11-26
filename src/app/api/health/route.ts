import { NextResponse } from "next/server";
import { ensureDbInitialized } from "@/db/bootstrap";
import { checkDatabaseHealth } from "@/db/client";
import { getServerEnv } from "@/lib/env";

export async function GET(): Promise<NextResponse> {
  const env = getServerEnv();
  let database = false;

  try {
    await ensureDbInitialized();
    database = await checkDatabaseHealth();
  } catch {
    database = false;
  }

  return NextResponse.json(
    {
      ok: database,
      database,
      aiConfigured: env.hasGeminiApiKey,
      mapsConfigured: env.hasGoogleMapsApiKey,
      timestampIso: new Date().toISOString(),
    },
    { status: database ? 200 : 503 }
  );
}
