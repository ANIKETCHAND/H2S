import { getDbClient, getInitPromise, setInitPromise } from "./client";
import { seedInitialData } from "./seed";

const LOCAL_PRAGMAS: readonly string[] = [
  "PRAGMA foreign_keys = ON;",
  "PRAGMA busy_timeout = 5000;",
];

const DDL_STATEMENTS: readonly string[] = [
  `CREATE TABLE IF NOT EXISTS household_profiles (
    id TEXT PRIMARY KEY,
    city TEXT NOT NULL,
    country TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    home_type TEXT NOT NULL,
    ventilation_type TEXT NOT NULL,
    has_hepa_purifier INTEGER NOT NULL,
    has_corsi_rosenthal INTEGER NOT NULL,
    stove_type TEXT NOT NULL,
    has_exhaust_hood INTEGER NOT NULL,
    commute_mode TEXT NOT NULL,
    commute_km_daily REAL NOT NULL,
    uses_incense INTEGER NOT NULL,
    uses_candles INTEGER NOT NULL,
    members_json TEXT NOT NULL,
    aqi_standard TEXT,
    created_at_iso TEXT NOT NULL,
    updated_at_iso TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS air_quality_snapshots (
    id TEXT PRIMARY KEY,
    cache_key TEXT NOT NULL,
    city TEXT NOT NULL,
    country TEXT NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    standard TEXT NOT NULL,
    source TEXT NOT NULL,
    aqi INTEGER NOT NULL,
    payload_json TEXT NOT NULL,
    observed_at_iso TEXT NOT NULL,
    created_at_iso TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS routine_plans (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES household_profiles(id) ON DELETE CASCADE,
    city TEXT NOT NULL,
    aqi INTEGER NOT NULL,
    aqi_standard TEXT NOT NULL,
    alert_level TEXT NOT NULL,
    summary TEXT NOT NULL,
    plan_json TEXT NOT NULL,
    ai_mode TEXT NOT NULL,
    generated_at_iso TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS action_logs (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES household_profiles(id) ON DELETE CASCADE,
    action_key TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    pm25_dose_saved_ug REAL NOT NULL,
    co2e_saved_kg REAL NOT NULL,
    pm25_emitted_saved_mg REAL NOT NULL,
    notes TEXT,
    completed_at_iso TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS chat_messages (
    id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES household_profiles(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    ai_mode TEXT,
    cited_metric_digest TEXT,
    created_at_iso TEXT NOT NULL
  );`,
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT,
    name TEXT NOT NULL,
    avatar_url TEXT,
    provider TEXT NOT NULL,
    created_at_iso TEXT NOT NULL,
    last_login_iso TEXT NOT NULL
  );`,
  "CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);",
  "CREATE INDEX IF NOT EXISTS idx_aq_snapshots_cache_key ON air_quality_snapshots(cache_key);",
  "CREATE INDEX IF NOT EXISTS idx_routine_plans_profile ON routine_plans(profile_id, generated_at_iso);",
  "CREATE INDEX IF NOT EXISTS idx_action_logs_profile ON action_logs(profile_id, completed_at_iso);",
  "CREATE INDEX IF NOT EXISTS idx_action_logs_completed ON action_logs(completed_at_iso DESC);",
  "CREATE INDEX IF NOT EXISTS idx_chat_messages_profile ON chat_messages(profile_id, created_at_iso);",
];

async function runInitialization(): Promise<void> {
  const client = getDbClient();

  for (const pragma of LOCAL_PRAGMAS) {
    try {
      await client.execute(pragma);
    } catch {
      // Remote LibSQL servers (e.g. Turso) manage locking and foreign-key pragmas server-side
    }
  }

  await client.batch([...DDL_STATEMENTS], "write");

  await seedInitialData(client);
}

/**
 * Ensures schema tables exist and initial seed data is loaded idempotently.
 */
export async function ensureDbInitialized(): Promise<void> {
  const existing = getInitPromise();
  if (existing) {
    return existing;
  }

  const promise = runInitialization().catch((error) => {
    setInitPromise(null);
    throw error;
  });

  setInitPromise(promise);
  return promise;
}
