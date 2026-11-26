import type { HouseholdMember } from "@/types/contracts";
import { getDbClient, getInitPromise, setInitPromise } from "./client";

const DDL_STATEMENTS: readonly string[] = [
  "PRAGMA foreign_keys = ON;",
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
  "CREATE INDEX IF NOT EXISTS idx_aq_snapshots_cache_key ON air_quality_snapshots(cache_key);",
  "CREATE INDEX IF NOT EXISTS idx_routine_plans_profile ON routine_plans(profile_id, generated_at_iso);",
  "CREATE INDEX IF NOT EXISTS idx_action_logs_profile ON action_logs(profile_id, completed_at_iso);",
  "CREATE INDEX IF NOT EXISTS idx_chat_messages_profile ON chat_messages(profile_id, created_at_iso);",
];

const SEEDED_PROFILES: ReadonlyArray<{
  id: string;
  city: string;
  country: string;
  lat: number;
  lon: number;
  homeType: string;
  ventilationType: string;
  hasHepaPurifier: number;
  hasCorsiRosenthal: number;
  stoveType: string;
  hasExhaustHood: number;
  commuteMode: string;
  commuteKmDaily: number;
  usesIncense: number;
  usesCandles: number;
  aqiStandard: string;
  members: HouseholdMember[];
}> = [
  {
    id: "profile-delhi-mehta",
    city: "New Delhi",
    country: "India",
    lat: 28.6139,
    lon: 77.209,
    homeType: "apartment",
    ventilationType: "natural_windows",
    hasHepaPurifier: 0,
    hasCorsiRosenthal: 1,
    stoveType: "lpg_gas",
    hasExhaustHood: 1,
    commuteMode: "car_petrol_diesel",
    commuteKmDaily: 24,
    usesIncense: 1,
    usesCandles: 0,
    aqiStandard: "INDIA_CPCB",
    members: [
      {
        id: "m-aarav",
        name: "Aarav Mehta",
        ageYears: 7,
        sensitivity: "infant_child",
        outdoorHoursDaily: 1.5,
        notes: "School bus commute at 07:30 during morning inversion",
      },
      {
        id: "m-kamla",
        name: "Kamla Mehta",
        ageYears: 71,
        sensitivity: "asthma_copd",
        outdoorHoursDaily: 0.5,
        notes: "Asthmatic senior; keeps rescue inhaler accessible",
      },
      {
        id: "m-priya",
        name: "Priya Mehta",
        ageYears: 38,
        sensitivity: "general",
        outdoorHoursDaily: 2,
        notes: "Office commute across Ring Road",
      },
    ],
  },
  {
    id: "profile-bengaluru-rao",
    city: "Bengaluru",
    country: "India",
    lat: 12.9716,
    lon: 77.5946,
    homeType: "apartment",
    ventilationType: "cross_ventilation",
    hasHepaPurifier: 1,
    hasCorsiRosenthal: 0,
    stoveType: "induction_electric",
    hasExhaustHood: 1,
    commuteMode: "public_transit",
    commuteKmDaily: 18,
    usesIncense: 0,
    usesCandles: 0,
    aqiStandard: "INDIA_CPCB",
    members: [
      {
        id: "m-ananya",
        name: "Ananya Rao",
        ageYears: 32,
        sensitivity: "pregnant",
        outdoorHoursDaily: 1,
        notes: "Avoids peak evening traffic intersections",
      },
      {
        id: "m-vikram",
        name: "Vikram Rao",
        ageYears: 66,
        sensitivity: "elderly",
        outdoorHoursDaily: 1,
        notes: "Prefers afternoon courtyard walks",
      },
      {
        id: "m-rohan",
        name: "Rohan Rao",
        ageYears: 34,
        sensitivity: "general",
        outdoorHoursDaily: 1.5,
        notes: "Metro commuter",
      },
    ],
  },
];

const SEEDED_LOGS: ReadonlyArray<{
  id: string;
  profileId: string;
  actionKey: string;
  title: string;
  category: string;
  pm25DoseSavedUg: number;
  co2eSavedKg: number;
  pm25EmittedSavedMg: number;
  notes: string;
  offsetMinutes: number;
}> = [
  {
    id: "log-seed-delhi-cr-box",
    profileId: "profile-delhi-mehta",
    actionKey: "corsi-rosenthal-bedroom",
    title: "Ran DIY Corsi-Rosenthal MERV-13 box during evening peak",
    category: "filtration",
    pm25DoseSavedUg: 640,
    co2eSavedKg: 0.15,
    pm25EmittedSavedMg: 0,
    notes: "Sealed balcony door and ran bedroom unit for 8 hours",
    offsetMinutes: 180,
  },
  {
    id: "log-seed-delhi-metro",
    profileId: "profile-delhi-mehta",
    actionKey: "shift-commute-metro",
    title: "Replaced 24 km petrol car drive with Delhi Metro + N95 walk",
    category: "commute",
    pm25DoseSavedUg: 290,
    co2eSavedKg: 4.1,
    pm25EmittedSavedMg: 480,
    notes: "Avoided morning Ring Road congestion",
    offsetMinutes: 120,
  },
  {
    id: "log-seed-delhi-combustion-free",
    profileId: "profile-delhi-mehta",
    actionKey: "skip-indoor-incense",
    title: "Switched prayer corner to combustion-free LED diya",
    category: "combustion_free",
    pm25DoseSavedUg: 410,
    co2eSavedKg: 0.08,
    pm25EmittedSavedMg: 210,
    notes: "Eliminated indoor incense smoke peak",
    offsetMinutes: 60,
  },
  {
    id: "log-seed-blr-ventilation",
    profileId: "profile-bengaluru-rao",
    actionKey: "timed-afternoon-ventilation",
    title: "Flushed apartment during 13:00-16:00 boundary-layer peak",
    category: "ventilation",
    pm25DoseSavedUg: 145,
    co2eSavedKg: 0.3,
    pm25EmittedSavedMg: 0,
    notes: "Cross-ventilated while wind speed > 10 km/h",
    offsetMinutes: 30,
  },
];

async function runInitialization(): Promise<void> {
  const client = getDbClient();

  for (const statement of DDL_STATEMENTS) {
    await client.execute(statement);
  }

  const countResult = await client.execute(
    "SELECT COUNT(*) AS count FROM household_profiles"
  );
  const profileCount = Number(countResult.rows[0]?.count ?? 0);

  if (profileCount === 0) {
    const baseTimeMs = Date.now();
    for (let index = 0; index < SEEDED_PROFILES.length; index += 1) {
      const profile = SEEDED_PROFILES[index];
      if (!profile) continue;
      const timestampIso = new Date(baseTimeMs - (SEEDED_PROFILES.length - index) * 1000).toISOString();

      await client.execute({
        sql: `INSERT OR IGNORE INTO household_profiles (
          id, city, country, lat, lon, home_type, ventilation_type,
          has_hepa_purifier, has_corsi_rosenthal, stove_type, has_exhaust_hood,
          commute_mode, commute_km_daily, uses_incense, uses_candles,
          members_json, aqi_standard, created_at_iso, updated_at_iso
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          profile.id,
          profile.city,
          profile.country,
          profile.lat,
          profile.lon,
          profile.homeType,
          profile.ventilationType,
          profile.hasHepaPurifier,
          profile.hasCorsiRosenthal,
          profile.stoveType,
          profile.hasExhaustHood,
          profile.commuteMode,
          profile.commuteKmDaily,
          profile.usesIncense,
          profile.usesCandles,
          JSON.stringify(profile.members),
          profile.aqiStandard,
          timestampIso,
          timestampIso,
        ],
      });
    }

    const logCountResult = await client.execute(
      "SELECT COUNT(*) AS count FROM action_logs"
    );
    const logCount = Number(logCountResult.rows[0]?.count ?? 0);
    if (logCount === 0) {
      for (const log of SEEDED_LOGS) {
        const completedAtIso = new Date(baseTimeMs - log.offsetMinutes * 60_000).toISOString();
        await client.execute({
          sql: `INSERT OR IGNORE INTO action_logs (
            id, profile_id, action_key, title, category,
            pm25_dose_saved_ug, co2e_saved_kg, pm25_emitted_saved_mg,
            notes, completed_at_iso
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            log.id,
            log.profileId,
            log.actionKey,
            log.title,
            log.category,
            log.pm25DoseSavedUg,
            log.co2eSavedKg,
            log.pm25EmittedSavedMg,
            log.notes,
            completedAtIso,
          ],
        });
      }
    }
  }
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
