import crypto from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { NotFoundError } from "@/errors";
import { logger } from "@/server/logging/logger";
import {
  AqiStandardSchema,
  HouseholdMemberSchema,
  HouseholdProfileInputSchema,
  HouseholdProfileSchema,
  type HouseholdMember,
  type HouseholdProfile,
  type HouseholdProfileInput,
} from "@/types/contracts";
import { ensureDbInitialized } from "../bootstrap";
import { getDb, getDbClient } from "../client";
import {
  householdProfiles,
  type HouseholdProfileRow,
} from "../schema";

const FALLBACK_RECOVERED_MEMBER: HouseholdMember = {
  id: "member-recovered",
  name: "Household Member",
  ageYears: 30,
  sensitivity: "general",
  outdoorHoursDaily: 2,
};

function mapProfileRow(row: HouseholdProfileRow): HouseholdProfile {
  let parsedMembers: HouseholdMember[];
  try {
    const rawMembers: unknown = JSON.parse(row.membersJson);
    const validatedMembers = HouseholdMemberSchema.array().min(1).parse(rawMembers);
    parsedMembers = validatedMembers;
  } catch (error) {
    logger.warn("profile-repo", `Corrupted membersJson for profile "${row.id}"`, error);
    parsedMembers = [FALLBACK_RECOVERED_MEMBER];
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

function attachMemberIds(members: ReadonlyArray<HouseholdMember>): HouseholdMember[] {
  return members.map((member) => ({
    ...member,
    id: member.id ?? `member-${crypto.randomUUID()}`,
  }));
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
  const membersWithIds = attachMemberIds(validated.members);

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

  return HouseholdProfileSchema.parse({
    ...validated,
    members: membersWithIds,
    id,
    createdAtIso: nowIso,
    updatedAtIso: nowIso,
  });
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

  const membersWithIds = attachMemberIds(mergedInput.members);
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

  return HouseholdProfileSchema.parse({
    ...mergedInput,
    members: membersWithIds,
    id,
    createdAtIso: existing.createdAtIso,
    updatedAtIso,
  });
}

export async function deleteProfile(id: string): Promise<boolean> {
  await ensureDbInitialized();
  const client = getDbClient();
  // Explicitly cascade dependent child rows across stateless HTTP LibSQL connections in one batch
  const results = await client.batch(
    [
      { sql: "DELETE FROM chat_messages WHERE profile_id = ?", args: [id] },
      { sql: "DELETE FROM action_logs WHERE profile_id = ?", args: [id] },
      { sql: "DELETE FROM routine_plans WHERE profile_id = ?", args: [id] },
      { sql: "DELETE FROM household_profiles WHERE id = ?", args: [id] },
    ],
    "write"
  );

  return (results[3]?.rowsAffected ?? 0) > 0;
}
