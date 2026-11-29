import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { UserSessionSchema, type UserSession } from "@/types/contracts";
import { ensureDbInitialized } from "../bootstrap";
import { getDb } from "../client";
import { users, type UserRow } from "../schema";

function mapUserRow(row: UserRow): UserSession {
  return UserSessionSchema.parse({
    id: row.id,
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

    const existingRow = existing[0];
    if (existingRow) {
      await db
        .update(users)
        .set({
          name: cleanName,
          lastLoginIso: nowIso,
        })
        .where(eq(users.id, existingRow.id));

      return UserSessionSchema.parse({
        id: existingRow.id,
        email: existingRow.email ?? undefined,
        name: cleanName,
        avatarUrl: existingRow.avatarUrl ?? undefined,
        provider: existingRow.provider,
        createdAtIso: existingRow.createdAtIso,
        lastLoginIso: nowIso,
      });
    }
  }

  const id = `user-${crypto.randomUUID()}`;
  await db.insert(users).values({
    id,
    email: normalizedEmail,
    name: cleanName,
    avatarUrl: null,
    provider: "demo",
    createdAtIso: nowIso,
    lastLoginIso: nowIso,
  });

  return UserSessionSchema.parse({
    id,
    email: normalizedEmail ?? undefined,
    name: cleanName,
    avatarUrl: undefined,
    provider: "demo",
    createdAtIso: nowIso,
    lastLoginIso: nowIso,
  });
}
