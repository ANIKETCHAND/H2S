import { NextResponse } from "next/server";
import { getServerEnv } from "@/config/env";
import { ensureDbInitialized } from "@/db/bootstrap";
import { checkDatabaseHealth } from "@/db/client";
import { createApiHandler } from "@/server/http";

export const GET = createApiHandler<Request | undefined>(
  {
    routeName: "api-health",
    fallbackErrorMessage: "Failed to check service health.",
  },
  async () => {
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
        googleOAuthConfigured: env.hasGoogleOAuthConfigured,
        timestampIso: new Date().toISOString(),
      },
      { status: database ? 200 : 503 }
    );
  }
);
