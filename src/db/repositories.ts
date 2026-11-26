import crypto from "node:crypto";
import { asc, desc, eq } from "drizzle-orm";
import {
  ActionLogRecordSchema,
  AqiStandardSchema,
  ChatMessageRecordSchema,
  CommunitySummarySchema,
  GeneratedSmogPlanSchema,
  HouseholdMemberSchema,
  HouseholdProfileInputSchema,
  HouseholdProfileSchema,
  type ActionCategory,
  type ActionLogRecord,
  type AirQualityReport,
  type ChatMessageRecord,
  type CommunitySummary,
  type GeneratedSmogPlan,
  type HouseholdMember,
  type HouseholdProfile,
  type HouseholdProfileInput,
  type ParsedActionLogInput,
} from "@/types/contracts";
import {
  CIGARETTE_EQUIVALENT_PM25_UG_M3,
  VENTILATION_L_PER_MIN,
} from "@/domain";
import { NotFoundError, ValidationError } from "@/lib/security/sanitize";
import { ensureDbInitialized } from "./bootstrap";
import { getDb } from "./client";
import {
  actionLogs,
  airQualitySnapshots,
  chatMessages,
  householdProfiles,
  routinePlans,
  type ActionLogRow,
  type ChatMessageRow,
  type HouseholdProfileRow,
} from "./schema";

// Berkeley Earth 22 ug/m3 over 24h at EPA resting ventilation (8 L/min = 11.52 m3/day)
const DAILY_DOSE_UG_PER_CIGARETTE =
  CIGARETTE_EQUIVALENT_PM25_UG_M3 * ((VENTILATION_L_PER_MIN.rest * 60 * 24) / 1000);

function roundTo(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function mapProfileRow(row: HouseholdProfileRow): HouseholdProfile {
  let parsedMembers: HouseholdMember[] = [];
  try {
    const rawMembers: unknown = JSON.parse(row.membersJson);
    parsedMembers = HouseholdMemberSchema.array().parse(rawMembers);
  } catch {
    parsedMembers = [];
  }

  const parsedStandard = row.aqiStandard
    ? AqiStandardSchema.safeParse(row.aqiStandard)
    : null;

  return HouseholdProfileSchema.parse({
    id: row.id,
    city: row.city,
    country: row.country,
    lat: row.lat,
    lon: row.lon,
    homeType: row.homeType,
    ventilationType: row.ventilationType,
    hasHepaPurifier: Boolean(row.hasHepaPurifier),
    hasCorsiRosenthal: Boolean(row.hasCorsiRosenthal),
    stoveType: row.stoveType,
    hasExhaustHood: Boolean(row.hasExhaustHood),
    commuteMode: row.commuteMode,
    commuteKmDaily: row.commuteKmDaily,
    usesIncense: Boolean(row.usesIncense),
    usesCandles: Boolean(row.usesCandles),
    members: parsedMembers,
    aqiStandard: parsedStandard?.success ? parsedStandard.data : undefined,
    createdAtIso: row.createdAtIso,
    updatedAtIso: row.updatedAtIso,
  });
}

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

function mapChatRow(row: ChatMessageRow): ChatMessageRecord {
  return ChatMessageRecordSchema.parse({
    id: row.id,
    profileId: row.profileId,
    role: row.role,
    content: row.content,
    createdAtIso: row.createdAtIso,
    aiMode: row.aiMode ?? undefined,
    citedMetricDigest: row.citedMetricDigest ?? undefined,
  });
}

export async function listProfiles(): Promise<HouseholdProfile[]> {
  await ensureDbInitialized();
  const db = getDb();
  const rows = await db
    .select()
    .from(householdProfiles)
    .orderBy(asc(householdProfiles.createdAtIso));
  return rows.map(mapProfileRow);
}

export async function getProfileById(id: string): Promise<HouseholdProfile | null> {
  await ensureDbInitialized();
  const db = getDb();
  const rows = await db
    .select()
    .from(householdProfiles)
    .where(eq(householdProfiles.id, id))
    .limit(1);
  const row = rows[0];
  return row ? mapProfileRow(row) : null;
}

export async function createProfile(
  input: HouseholdProfileInput
): Promise<HouseholdProfile> {
  await ensureDbInitialized();
  const validated = HouseholdProfileInputSchema.parse(input);
  const db = getDb();
  const nowIso = new Date().toISOString();
  const id = `profile-${crypto.randomUUID()}`;

  const membersWithIds: HouseholdMember[] = validated.members.map((member) => ({
    ...member,
    id: member.id ?? `member-${crypto.randomUUID()}`,
  }));

  await db.insert(householdProfiles).values({
    id,
    city: validated.city,
    country: validated.country,
    lat: validated.lat,
    lon: validated.lon,
    homeType: validated.homeType,
    ventilationType: validated.ventilationType,
    hasHepaPurifier: validated.hasHepaPurifier,
    hasCorsiRosenthal: validated.hasCorsiRosenthal,
    stoveType: validated.stoveType,
    hasExhaustHood: validated.hasExhaustHood,
    commuteMode: validated.commuteMode,
    commuteKmDaily: validated.commuteKmDaily,
    usesIncense: validated.usesIncense,
    usesCandles: validated.usesCandles,
    membersJson: JSON.stringify(membersWithIds),
    aqiStandard: validated.aqiStandard ?? null,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  });

  const created = await getProfileById(id);
  if (!created) {
    throw new Error("Failed to read back created household profile.");
  }
  return created;
}

export async function updateProfile(
  id: string,
  patch: Partial<HouseholdProfileInput>
): Promise<HouseholdProfile> {
  await ensureDbInitialized();
  const existing = await getProfileById(id);
  if (!existing) {
    throw new NotFoundError(`Household profile "${id}" was not found.`);
  }

  const mergedInput = HouseholdProfileInputSchema.parse({
    city: patch.city ?? existing.city,
    country: patch.country ?? existing.country,
    lat: patch.lat ?? existing.lat,
    lon: patch.lon ?? existing.lon,
    homeType: patch.homeType ?? existing.homeType,
    ventilationType: patch.ventilationType ?? existing.ventilationType,
    hasHepaPurifier: patch.hasHepaPurifier ?? existing.hasHepaPurifier,
    hasCorsiRosenthal: patch.hasCorsiRosenthal ?? existing.hasCorsiRosenthal,
    stoveType: patch.stoveType ?? existing.stoveType,
    hasExhaustHood: patch.hasExhaustHood ?? existing.hasExhaustHood,
    commuteMode: patch.commuteMode ?? existing.commuteMode,
    commuteKmDaily: patch.commuteKmDaily ?? existing.commuteKmDaily,
    usesIncense: patch.usesIncense ?? existing.usesIncense,
    usesCandles: patch.usesCandles ?? existing.usesCandles,
    members: patch.members ?? existing.members,
    aqiStandard:
      patch.aqiStandard !== undefined ? patch.aqiStandard : existing.aqiStandard,
  });

  const membersWithIds: HouseholdMember[] = mergedInput.members.map((member) => ({
    ...member,
    id: member.id ?? `member-${crypto.randomUUID()}`,
  }));

  const db = getDb();
  const updatedAtIso = new Date().toISOString();

  await db
    .update(householdProfiles)
    .set({
      city: mergedInput.city,
      country: mergedInput.country,
      lat: mergedInput.lat,
      lon: mergedInput.lon,
      homeType: mergedInput.homeType,
      ventilationType: mergedInput.ventilationType,
      hasHepaPurifier: mergedInput.hasHepaPurifier,
      hasCorsiRosenthal: mergedInput.hasCorsiRosenthal,
      stoveType: mergedInput.stoveType,
      hasExhaustHood: mergedInput.hasExhaustHood,
      commuteMode: mergedInput.commuteMode,
      commuteKmDaily: mergedInput.commuteKmDaily,
      usesIncense: mergedInput.usesIncense,
      usesCandles: mergedInput.usesCandles,
      membersJson: JSON.stringify(membersWithIds),
      aqiStandard: mergedInput.aqiStandard ?? null,
      updatedAtIso,
    })
    .where(eq(householdProfiles.id, id));

  const updated = await getProfileById(id);
  if (!updated) {
    throw new NotFoundError(`Household profile "${id}" was not found after update.`);
  }
  return updated;
}

export async function deleteProfile(id: string): Promise<boolean> {
  await ensureDbInitialized();
  const existing = await getProfileById(id);
  if (!existing) {
    return false;
  }

  const db = getDb();
  await db.delete(householdProfiles).where(eq(householdProfiles.id, id));
  return true;
}

export async function saveAirQualitySnapshot(
  report: AirQualityReport
): Promise<void> {
  await ensureDbInitialized();
  const db = getDb();
  const cacheKey = `${report.lat.toFixed(2)},${report.lon.toFixed(2)}`;
  const nowIso = new Date().toISOString();

  await db.insert(airQualitySnapshots).values({
    id: `aq-${crypto.randomUUID()}`,
    cacheKey,
    city: report.city,
    country: report.country,
    lat: report.lat,
    lon: report.lon,
    standard: report.standard,
    source: report.source,
    aqi: report.aqi,
    payloadJson: JSON.stringify(report),
    observedAtIso: report.observedAtIso,
    createdAtIso: nowIso,
  });
}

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
    return parsed.success ? parsed.data : null;
  } catch {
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

export async function listActionLogs(limit = 50): Promise<ActionLogRecord[]> {
  await ensureDbInitialized();
  const db = getDb();
  const rows = await db
    .select()
    .from(actionLogs)
    .orderBy(desc(actionLogs.completedAtIso))
    .limit(limit);
  return rows.map(mapActionLogRow);
}

export async function getCommunitySummary(): Promise<CommunitySummary> {
  await ensureDbInitialized();
  const db = getDb();
  const allRows = await db
    .select()
    .from(actionLogs)
    .orderBy(desc(actionLogs.completedAtIso));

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
    recentActions: allRows.slice(0, 25).map(mapActionLogRow),
  });
}

export async function createActionLog(
  input: ParsedActionLogInput
): Promise<{ log: ActionLogRecord; summary: CommunitySummary }> {
  await ensureDbInitialized();
  const profile = await getProfileById(input.profileId);
  if (!profile) {
    throw new NotFoundError(`Household profile "${input.profileId}" was not found.`);
  }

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
    throw new Error("Failed to load saved action log.");
  }

  const summary = await getCommunitySummary();
  return {
    log: mapActionLogRow(createdRow),
    summary,
  };
}

export async function deleteActionLog(
  id: string
): Promise<{ deletedId: string; summary: CommunitySummary }> {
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
  const summary = await getCommunitySummary();
  return {
    deletedId: id,
    summary,
  };
}

export async function listChatMessages(
  profileId: string,
  limit = 30
): Promise<ChatMessageRecord[]> {
  await ensureDbInitialized();
  const db = getDb();
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.profileId, profileId))
    .orderBy(desc(chatMessages.createdAtIso))
    .limit(limit);

  return rows.reverse().map(mapChatRow);
}

export async function saveChatMessage(
  input: Omit<ChatMessageRecord, "id" | "createdAtIso"> & { createdAtIso?: string }
): Promise<ChatMessageRecord> {
  await ensureDbInitialized();
  const db = getDb();
  const id = `msg-${crypto.randomUUID()}`;
  const createdAtIso = input.createdAtIso ?? new Date().toISOString();

  await db.insert(chatMessages).values({
    id,
    profileId: input.profileId,
    role: input.role,
    content: input.content,
    aiMode: input.aiMode ?? null,
    citedMetricDigest: input.citedMetricDigest ?? null,
    createdAtIso,
  });

  return ChatMessageRecordSchema.parse({
    id,
    profileId: input.profileId,
    role: input.role,
    content: input.content,
    createdAtIso,
    aiMode: input.aiMode,
    citedMetricDigest: input.citedMetricDigest,
  });
}
