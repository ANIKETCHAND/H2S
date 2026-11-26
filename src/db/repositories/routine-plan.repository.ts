import { desc, eq } from "drizzle-orm";
import { logger } from "@/server/logging/logger";
import {
  GeneratedSmogPlanSchema,
  type GeneratedSmogPlan,
} from "@/types/contracts";
import { ensureDbInitialized } from "../bootstrap";
import { getDb } from "../client";
import { routinePlans } from "../schema";

export async function getLatestRoutinePlan(
  profileId: string
): Promise<GeneratedSmogPlan | null> {
  await ensureDbInitialized();
  const db = getDb();
  const rows = await db
    .select()
    .from(routinePlans)
    .where(eq(routinePlans.profileId, profileId))
    .orderBy(desc(routinePlans.generatedAtIso))
    .limit(1);

  const row = rows[0];
  if (!row) {
    return null;
  }

  try {
    const parsed = GeneratedSmogPlanSchema.safeParse(JSON.parse(row.planJson));
    if (!parsed.success) {
      logger.warn(
        "routine-plan-repo",
        `Stored routine plan "${row.id}" failed schema validation`
      );
      return null;
    }
    return parsed.data;
  } catch (error) {
    logger.warn(
      "routine-plan-repo",
      `Failed to parse stored routine plan JSON "${row.id}"`,
      error
    );
    return null;
  }
}

export async function saveRoutinePlan(plan: GeneratedSmogPlan): Promise<void> {
  await ensureDbInitialized();
  const validated = GeneratedSmogPlanSchema.parse(plan);
  const db = getDb();

  await db.insert(routinePlans).values({
    id: validated.id,
    profileId: validated.profileId,
    city: validated.city,
    aqi: validated.aqi,
    aqiStandard: validated.aqiStandard,
    alertLevel: validated.alertLevel,
    summary: validated.summary,
    planJson: JSON.stringify(validated),
    aiMode: validated.telemetry.aiMode,
    generatedAtIso: validated.generatedAtIso,
  });
}
