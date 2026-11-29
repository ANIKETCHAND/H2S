import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { INFRASTRUCTURE_CONFIG } from "@/config/server.config";
import { computeDoseCigaretteEquivalents } from "@/domain";
import { NotFoundError, ValidationError } from "@/errors";
import {
  ActionLogRecordSchema,
  CommunitySummarySchema,
  type ActionLogRecord,
  type CommunitySummary,
  type ParsedActionLogInput,
} from "@/types/contracts";
import { roundTo } from "@/utils/math";
import { ensureDbInitialized } from "../bootstrap";
import { getDb, getDbClient } from "../client";
import { actionLogs, householdProfiles, type ActionLogRow } from "../schema";

function mapActionLogRow(row: ActionLogRow): ActionLogRecord {
  return ActionLogRecordSchema.parse({
    id: row.id,
    profileId: row.profileId,
    actionKey: row.actionKey,
    title: row.title,
    category: row.category,
    pm25DoseSavedUg: row.pm25DoseSavedUg,
    co2eSavedKg: row.co2eSavedKg,
    pm25EmittedSavedMg: row.pm25EmittedSavedMg,
    notes: row.notes ?? undefined,
    completedAtIso: row.completedAtIso,
  });
}

async function insertActionLog(
  input: ParsedActionLogInput
): Promise<ActionLogRecord> {
  const db = getDb();
  const id = `log-${crypto.randomUUID()}`;
  const completedAtIso = new Date().toISOString();

  await db.insert(actionLogs).values({
    id,
    profileId: input.profileId,
    actionKey: input.actionKey,
    title: input.title,
    category: input.category,
    pm25DoseSavedUg: input.pm25DoseSavedUg,
    co2eSavedKg: input.co2eSavedKg,
    pm25EmittedSavedMg: input.pm25EmittedSavedMg,
    notes: input.notes ?? null,
    completedAtIso,
  });

  return ActionLogRecordSchema.parse({
    id,
    profileId: input.profileId,
    actionKey: input.actionKey,
    title: input.title,
    category: input.category,
    pm25DoseSavedUg: input.pm25DoseSavedUg,
    co2eSavedKg: input.co2eSavedKg,
    pm25EmittedSavedMg: input.pm25EmittedSavedMg,
    notes: input.notes,
    completedAtIso,
  });
}

async function deleteActionLogById(id: string): Promise<string> {
  await ensureDbInitialized();
  const trimmedId = id.trim();
  if (!trimmedId) {
    throw new ValidationError("Action log id is required.");
  }

  const db = getDb();
  const deleted = await db
    .delete(actionLogs)
    .where(eq(actionLogs.id, trimmedId))
    .returning({ id: actionLogs.id });

  if (!deleted[0]) {
    throw new NotFoundError(`Action log "${id}" was not found.`);
  }

  return trimmedId;
}

/**
 * Aggregates household and neighborhood impact totals across all logged actions using SQL aggregates
 * plus a bounded `LIMIT` query for the most recent activity feed.
 */
export async function getCommunitySummary(): Promise<CommunitySummary> {
  await ensureDbInitialized();
  const client = getDbClient();
  const db = getDb();

  const [aggregateResult, recentRows] = await Promise.all([
    client.execute(
      `SELECT
        COUNT(*) AS total_actions_logged,
        COUNT(DISTINCT profile_id) AS active_households,
        COALESCE(SUM(CASE WHEN pm25_dose_saved_ug > 0 THEN pm25_dose_saved_ug ELSE 0 END), 0) AS total_pm25_dose_saved_ug,
        COALESCE(SUM(CASE WHEN co2e_saved_kg > 0 THEN co2e_saved_kg ELSE 0 END), 0) AS total_co2e_saved_kg,
        COALESCE(SUM(CASE WHEN pm25_emitted_saved_mg > 0 THEN pm25_emitted_saved_mg ELSE 0 END), 0) AS total_pm25_emitted_saved_mg
      FROM action_logs`
    ),
    db
      .select()
      .from(actionLogs)
      .orderBy(desc(actionLogs.completedAtIso))
      .limit(INFRASTRUCTURE_CONFIG.recentActionsDisplayLimit),
  ]);

  const agg = aggregateResult.rows[0];
  const totalActionsLogged = Math.max(0, Number(agg?.total_actions_logged ?? 0));
  const activeHouseholds = Math.max(0, Number(agg?.active_households ?? 0));
  const totalPm25DoseSavedUg = Math.max(0, Number(agg?.total_pm25_dose_saved_ug ?? 0));
  const totalCo2eSavedKg = Math.max(0, Number(agg?.total_co2e_saved_kg ?? 0));
  const totalPm25EmittedSavedMg = Math.max(
    0,
    Number(agg?.total_pm25_emitted_saved_mg ?? 0)
  );

  const divisor = Math.max(1, activeHouseholds);
  const projected100HomesCo2eKg = roundTo((totalCo2eSavedKg / divisor) * 100, 2);
  const projected100HomesPm25SavedG = roundTo(
    ((totalPm25EmittedSavedMg / divisor) * 100) / 1000,
    2
  );
  const cigaretteEquivalentsAvoided =
    computeDoseCigaretteEquivalents(totalPm25DoseSavedUg);

  return CommunitySummarySchema.parse({
    totalActionsLogged,
    activeHouseholds,
    totalPm25DoseSavedUg: roundTo(totalPm25DoseSavedUg, 1),
    totalCo2eSavedKg: roundTo(totalCo2eSavedKg, 2),
    totalPm25EmittedSavedMg: roundTo(totalPm25EmittedSavedMg, 1),
    cigaretteEquivalentsAvoided,
    projected100HomesCo2eKg,
    projected100HomesPm25SavedG,
    recentActions: recentRows.map(mapActionLogRow),
  });
}

/**
 * Persists a validated household action log and returns the updated community summary.
 * @throws {NotFoundError} When the referenced household profile does not exist.
 */
export async function createActionLog(
  input: ParsedActionLogInput
): Promise<{ log: ActionLogRecord; summary: CommunitySummary }> {
  await ensureDbInitialized();
  const db = getDb();
  const existingProfile = await db
    .select({ id: householdProfiles.id })
    .from(householdProfiles)
    .where(eq(householdProfiles.id, input.profileId))
    .limit(1);

  if (!existingProfile[0]) {
    throw new NotFoundError(`Household profile "${input.profileId}" was not found.`);
  }

  const log = await insertActionLog(input);
  const summary = await getCommunitySummary();
  return { log, summary };
}

/**
 * Deletes an action log by ID and returns the updated community summary.
 * @throws {ValidationError} When `id` is empty.
 * @throws {NotFoundError} When no action log matches `id`.
 */
export async function deleteActionLog(
  id: string
): Promise<{ deletedId: string; summary: CommunitySummary }> {
  const deletedId = await deleteActionLogById(id);
  const summary = await getCommunitySummary();
  return { deletedId, summary };
}
