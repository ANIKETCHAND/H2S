import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { getServerEnv } from "@/lib/env";
import * as schema from "./schema";

export type VayuGuardDb = LibSQLDatabase<typeof schema>;

interface DbSingletonState {
  client: Client | null;
  db: VayuGuardDb | null;
  activeUrl: string | null;
  overrideUrl: string | null;
  initPromise: Promise<void> | null;
}

const globalForDb = globalThis as typeof globalThis & {
  __vayuGuardDbState?: DbSingletonState;
};

function getState(): DbSingletonState {
  if (!globalForDb.__vayuGuardDbState) {
    globalForDb.__vayuGuardDbState = {
      client: null,
      db: null,
      activeUrl: null,
      overrideUrl: null,
      initPromise: null,
    };
  }
  return globalForDb.__vayuGuardDbState;
}

/**
 * Resolves the database URL safely across local dev, tests (:memory:), and Vercel serverless (/tmp).
 */
export function resolveDatabaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed === ":memory:" || trimmed === "file::memory:") {
    return ":memory:";
  }

  const effectiveUrl =
    process.env.VERCEL === "1" && trimmed.startsWith("file:./")
      ? "file:/tmp/vayuguard.db"
      : trimmed;

  if (effectiveUrl.startsWith("file:")) {
    const withoutScheme = effectiveUrl.slice("file:".length);
    const filePathOnly = withoutScheme.split("?")[0] ?? "";
    if (filePathOnly && filePathOnly !== ":memory:") {
      const targetDir = path.dirname(filePathOnly);
      if (targetDir && targetDir !== ".") {
        fs.mkdirSync(targetDir, { recursive: true });
      }
    }
  }

  return effectiveUrl;
}

export function getDbClient(): Client {
  const state = getState();
  const env = getServerEnv();
  const desiredUrl = resolveDatabaseUrl(state.overrideUrl ?? env.DATABASE_URL);

  if (state.client && state.activeUrl === desiredUrl) {
    return state.client;
  }

  if (state.client) {
    state.client.close();
    state.client = null;
    state.db = null;
    state.initPromise = null;
  }

  const isRemote =
    desiredUrl.startsWith("libsql://") ||
    desiredUrl.startsWith("https://") ||
    desiredUrl.startsWith("http://") ||
    desiredUrl.startsWith("wss://") ||
    desiredUrl.startsWith("ws://");

  const client = createClient({
    url: desiredUrl,
    ...(isRemote && env.DATABASE_AUTH_TOKEN ? { authToken: env.DATABASE_AUTH_TOKEN } : {}),
  });

  state.client = client;
  state.db = drizzle(client, { schema });
  state.activeUrl = desiredUrl;
  return client;
}

export function getDb(): VayuGuardDb {
  const state = getState();
  getDbClient();
  if (!state.db) {
    throw new Error("Database instance failed to initialize.");
  }
  return state.db;
}

export function getInitPromise(): Promise<void> | null {
  return getState().initPromise;
}

export function setInitPromise(promise: Promise<void> | null): void {
  getState().initPromise = promise;
}

/**
 * Resets the database singleton for isolated Vitest runs (e.g. `":memory:"`).
 */
export function resetDbClientForTests(url = ":memory:"): void {
  const state = getState();
  if (state.client) {
    state.client.close();
  }
  state.client = null;
  state.db = null;
  state.activeUrl = null;
  state.overrideUrl = url;
  state.initPromise = null;
}

export async function checkDatabaseHealth(): Promise<boolean> {
  try {
    const client = getDbClient();
    await client.execute("SELECT 1");
    return true;
  } catch {
    return false;
  }
}
