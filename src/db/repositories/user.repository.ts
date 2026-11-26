import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { DatabaseError } from "@/errors";
import { UserSessionSchema, type UserSession } from "@/types/contracts";
import { ensureDbInitialized } from "../bootstrap";
import { getDb } from "../client";
import { users, type UserRow } from "../schema";

function mapUserRow(row: UserRow): UserSession {
  return UserSessionSchema.parse({
    id: row.id,
    googleSub: row.googleSub ?? undefined,
    email: row.email ?? undefined,
    name: row.name,
    avatarUrl: row.avatarUrl ?? undefined,
    provider: row.provider,
    createdAtIso: row.createdAtIso,
    lastLoginIso: row.lastLoginIso,
  });
}

/**
 * Retrieves an authenticated user record by primary ID, or `null` if absent.
 */
export async function getUserById(id: string): Promise<UserSession | null> {
  await ensureDbInitialized();
  const db = getDb();
  const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
  const row = rows[0];
  return row ? mapUserRow(row) : null;
}

/**
 * Inserts or updates a Google-authenticated user keyed by immutable Google OIDC `sub`.
 */
export async function upsertGoogleUser(input: {
  googleSub: string;
  email?: string;
  name: string;
  avatarUrl?: string;
}): Promise<UserSession> {
  await ensureDbInitialized();
  const db = getDb();
  const nowIso = new Date().toISOString();
  const normalizedEmail = input.email?.trim().toLowerCase() || null;

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.googleSub, input.googleSub))
    .limit(1);

  if (existing[0]) {
    await db
      .update(users)
      .set({
        email: normalizedEmail ?? existing[0].email,
        name: input.name.trim(),
        avatarUrl: input.avatarUrl ?? existing[0].avatarUrl,
        lastLoginIso: nowIso,
      })
      .where(eq(users.id, existing[0].id));

    const updated = await getUserById(existing[0].id);
    if (!updated) {
      throw new DatabaseError("Failed to read back updated Google user.");
    }
    return updated;
  }

  const id = `user-${crypto.randomUUID()}`;
  await db.insert(users).values({
    id,
    googleSub: input.googleSub,
    email: normalizedEmail,
    name: input.name.trim(),
    avatarUrl: input.avatarUrl ?? null,
    provider: "google",
    createdAtIso: nowIso,
    lastLoginIso: nowIso,
  });

  const created = await getUserById(id);
  if (!created) {
    throw new DatabaseError("Failed to read back created Google user.");
  }
  return created;
}

/**
 * Inserts or updates a local/guided demo user session in the database.
 */
export async function upsertDemoUser(input: {
  name: string;
  email?: string;
}): Promise<UserSession> {
  await ensureDbInitialized();
  const db = getDb();
  const nowIso = new Date().toISOString();
  const cleanName = input.name.trim();
  const normalizedEmail = input.email?.trim().toLowerCase() || null;

  if (normalizedEmail) {
    const existing = await db
      .select()
      .from(users)
      .where(and(eq(users.provider, "demo"), eq(users.email, normalizedEmail)))
      .limit(1);

    if (existing[0]) {
      await db
        .update(users)
        .set({
          name: cleanName,
          lastLoginIso: nowIso,
        })
        .where(eq(users.id, existing[0].id));

      const updated = await getUserById(existing[0].id);
      if (!updated) {
        throw new DatabaseError("Failed to read back updated demo user.");
      }
      return updated;
    }
  }

  const id = `user-${crypto.randomUUID()}`;
  await db.insert(users).values({
    id,
    googleSub: null,
    email: normalizedEmail,
    name: cleanName,
    avatarUrl: null,
    provider: "demo",
    createdAtIso: nowIso,
    lastLoginIso: nowIso,
  });

  const created = await getUserById(id);
  if (!created) {
    throw new DatabaseError("Failed to read back created demo user.");
  }
  return created;
}
