import fs from "node:fs";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { getServerConfig } from "@/config/server.config";
import { DatabaseError } from "@/errors";
import { logger } from "@/server/logging/logger";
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
 * Resolves the database URL safely across local dev, tests (`:memory:`), and Vercel serverless (`/tmp`).
 */
export function resolveDatabaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (trimmed === ":memory:" || trimmed === "file::memory:") {
    return ":memory:";
  }

  const { database } = getServerConfig();
  const effectiveUrl =
    database.isVercel && trimmed.startsWith("file:") && !trimmed.startsWith("file:/")
      ? database.vercelTmpDatabaseUrl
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

/**
 * Returns the singleton LibSQL client, re-creating it if the effective URL changed.
 */
export function getDbClient(): Client {
  const state = getState();
  const { database } = getServerConfig();
  const desiredUrl = resolveDatabaseUrl(state.overrideUrl ?? database.url);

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
    ...(isRemote && database.authToken ? { authToken: database.authToken } : {}),
  });

  state.client = client;
  state.db = drizzle(client, { schema });
  state.activeUrl = desiredUrl;
  return client;
}

/**
 * Returns the Drizzle ORM database instance.
 */
export function getDb(): VayuGuardDb {
  const state = getState();
  getDbClient();
  if (!state.db) {
    throw new DatabaseError("Database instance failed to initialize.");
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

/**
 * Executes a lightweight liveness query against the active database.
 */
export async function checkDatabaseHealth(): Promise<boolean> {
  try {
    const client = getDbClient();
    await client.execute("SELECT 1");
    return true;
  } catch (error) {
    logger.warn("db-health", "Database health check failed", error);
    return false;
  }
}
