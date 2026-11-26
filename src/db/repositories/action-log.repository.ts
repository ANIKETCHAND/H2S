import crypto from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { INFRASTRUCTURE_CONFIG } from "@/config/server.config";
import {
  CIGARETTE_EQUIVALENT_PM25_UG_M3,
  VENTILATION_L_PER_MIN,
} from "@/domain";
import { DatabaseError, NotFoundError, ValidationError } from "@/errors";
import {
  ActionLogRecordSchema,
  CommunitySummarySchema,
  type ActionCategory,
  type ActionLogRecord,
  type CommunitySummary,
  type ParsedActionLogInput,
} from "@/types/contracts";
import { roundTo } from "@/utils/math";
import { ensureDbInitialized } from "../bootstrap";
import { getDb } from "../client";
import { actionLogs, type ActionLogRow } from "../schema";
import { getProfileById } from "./profile.repository";

// Berkeley Earth 22 ug/m3 over 24h at EPA resting ventilation (8 L/min = 11.52 m3/day)
const DAILY_DOSE_UG_PER_CIGARETTE =
  CIGARETTE_EQUIVALENT_PM25_UG_M3 * ((VENTILATION_L_PER_MIN.rest * 60 * 24) / 1000);

function mapActionLogRow(row: ActionLogRow): ActionLogRecord {
  return ActionLogRecordSchema.parse({
    id: row.id,
    profileId: row.profileId,
    actionKey: row.actionKey,
    title: row.title,
    category: row.category as ActionCategory,
    pm25DoseSavedUg: row.pm25DoseSavedUg,
    co2eSavedKg: row.co2eSavedKg,
    pm25EmittedSavedMg: row.pm25EmittedSavedMg,
    notes: row.notes ?? undefined,
    completedAtIso: row.completedAtIso,
  });
}

export async function listActionLogs(
  limit: number = INFRASTRUCTURE_CONFIG.defaultActionLogLimit
): Promise<ActionLogRecord[]> {
  await ensureDbInitialized();
  const db = getDb();
  const rows = await db
    .select()
    .from(actionLogs)
    .orderBy(desc(actionLogs.completedAtIso))
    .limit(limit);
  return rows.map(mapActionLogRow);
}

async function listAllActionLogs(): Promise<ActionLogRecord[]> {
  await ensureDbInitialized();
  const db = getDb();
  const rows = await db
    .select()
    .from(actionLogs)
    .orderBy(desc(actionLogs.completedAtIso));
  return rows.map(mapActionLogRow);
}

async function insertActionLog(
  input: ParsedActionLogInput
): Promise<ActionLogRecord> {
  await ensureDbInitialized();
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

  const createdRows = await db
    .select()
    .from(actionLogs)
    .where(eq(actionLogs.id, id))
    .limit(1);
  const createdRow = createdRows[0];
  if (!createdRow) {
    throw new DatabaseError("Failed to load saved action log.");
  }

  return mapActionLogRow(createdRow);
}

async function deleteActionLogById(id: string): Promise<string> {
  await ensureDbInitialized();
  if (!id.trim()) {
    throw new ValidationError("Action log id is required.");
  }

  const db = getDb();
  const existing = await db
    .select()
    .from(actionLogs)
    .where(eq(actionLogs.id, id))
    .limit(1);

  if (!existing[0]) {
    throw new NotFoundError(`Action log "${id}" was not found.`);
  }

  await db.delete(actionLogs).where(eq(actionLogs.id, id));
  return id;
}

/**
 * Aggregates household and neighborhood impact totals across all logged actions.
 */
export async function getCommunitySummary(): Promise<CommunitySummary> {
  const allRows = await listAllActionLogs();

  const uniqueProfiles = new Set<string>();
  let totalPm25DoseSavedUg = 0;
  let totalCo2eSavedKg = 0;
  let totalPm25EmittedSavedMg = 0;

  for (const row of allRows) {
    uniqueProfiles.add(row.profileId);
    totalPm25DoseSavedUg += Math.max(0, row.pm25DoseSavedUg);
    totalCo2eSavedKg += Math.max(0, row.co2eSavedKg);
    totalPm25EmittedSavedMg += Math.max(0, row.pm25EmittedSavedMg);
  }

  const activeHouseholds = uniqueProfiles.size;
  const divisor = Math.max(1, activeHouseholds);

  const projected100HomesCo2eKg = roundTo((totalCo2eSavedKg / divisor) * 100, 2);
  const projected100HomesPm25SavedG = roundTo(
    ((totalPm25EmittedSavedMg / divisor) * 100) / 1000,
    2
  );
  const cigaretteEquivalentsAvoided = roundTo(
    totalPm25DoseSavedUg / DAILY_DOSE_UG_PER_CIGARETTE,
    2
  );

  return CommunitySummarySchema.parse({
    totalActionsLogged: allRows.length,
    activeHouseholds,
    totalPm25DoseSavedUg: roundTo(totalPm25DoseSavedUg, 1),
    totalCo2eSavedKg: roundTo(totalCo2eSavedKg, 2),
    totalPm25EmittedSavedMg: roundTo(totalPm25EmittedSavedMg, 1),
    cigaretteEquivalentsAvoided,
    projected100HomesCo2eKg,
    projected100HomesPm25SavedG,
    recentActions: allRows.slice(0, INFRASTRUCTURE_CONFIG.recentActionsDisplayLimit),
  });
}

/**
 * Persists a validated household action log and returns the updated community summary.
 * @throws {NotFoundError} When the referenced household profile does not exist.
 */
export async function createActionLog(
  input: ParsedActionLogInput
): Promise<{ log: ActionLogRecord; summary: CommunitySummary }> {
  const profile = await getProfileById(input.profileId);
  if (!profile) {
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
