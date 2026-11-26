import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const householdProfiles = sqliteTable("household_profiles", {
  id: text("id").primaryKey(),
  city: text("city").notNull(),
  country: text("country").notNull(),
  lat: real("lat").notNull(),
  lon: real("lon").notNull(),
  homeType: text("home_type").notNull(),
  ventilationType: text("ventilation_type").notNull(),
  hasHepaPurifier: integer("has_hepa_purifier", { mode: "boolean" }).notNull(),
  hasCorsiRosenthal: integer("has_corsi_rosenthal", { mode: "boolean" }).notNull(),
  stoveType: text("stove_type").notNull(),
  hasExhaustHood: integer("has_exhaust_hood", { mode: "boolean" }).notNull(),
  commuteMode: text("commute_mode").notNull(),
  commuteKmDaily: real("commute_km_daily").notNull(),
  usesIncense: integer("uses_incense", { mode: "boolean" }).notNull(),
  usesCandles: integer("uses_candles", { mode: "boolean" }).notNull(),
  membersJson: text("members_json").notNull(),
  aqiStandard: text("aqi_standard"),
  createdAtIso: text("created_at_iso").notNull(),
  updatedAtIso: text("updated_at_iso").notNull(),
});

export const airQualitySnapshots = sqliteTable("air_quality_snapshots", {
  id: text("id").primaryKey(),
  cacheKey: text("cache_key").notNull(),
  city: text("city").notNull(),
  country: text("country").notNull(),
  lat: real("lat").notNull(),
  lon: real("lon").notNull(),
  standard: text("standard").notNull(),
  source: text("source").notNull(),
  aqi: integer("aqi").notNull(),
  payloadJson: text("payload_json").notNull(),
  observedAtIso: text("observed_at_iso").notNull(),
  createdAtIso: text("created_at_iso").notNull(),
});

export const routinePlans = sqliteTable("routine_plans", {
  id: text("id").primaryKey(),
  profileId: text("profile_id")
    .notNull()
    .references(() => householdProfiles.id, { onDelete: "cascade" }),
  city: text("city").notNull(),
  aqi: integer("aqi").notNull(),
  aqiStandard: text("aqi_standard").notNull(),
  alertLevel: text("alert_level").notNull(),
  summary: text("summary").notNull(),
  planJson: text("plan_json").notNull(),
  aiMode: text("ai_mode").notNull(),
  generatedAtIso: text("generated_at_iso").notNull(),
});

export const actionLogs = sqliteTable("action_logs", {
  id: text("id").primaryKey(),
  profileId: text("profile_id")
    .notNull()
    .references(() => householdProfiles.id, { onDelete: "cascade" }),
  actionKey: text("action_key").notNull(),
  title: text("title").notNull(),
  category: text("category").notNull(),
  pm25DoseSavedUg: real("pm25_dose_saved_ug").notNull(),
  co2eSavedKg: real("co2e_saved_kg").notNull(),
  pm25EmittedSavedMg: real("pm25_emitted_saved_mg").notNull(),
  notes: text("notes"),
  completedAtIso: text("completed_at_iso").notNull(),
});

export const chatMessages = sqliteTable("chat_messages", {
  id: text("id").primaryKey(),
  profileId: text("profile_id")
    .notNull()
    .references(() => householdProfiles.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  aiMode: text("ai_mode"),
  citedMetricDigest: text("cited_metric_digest"),
  createdAtIso: text("created_at_iso").notNull(),
});

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  googleSub: text("google_sub").unique(),
  email: text("email"),
  name: text("name").notNull(),
  avatarUrl: text("avatar_url"),
  provider: text("provider").notNull(),
  createdAtIso: text("created_at_iso").notNull(),
  lastLoginIso: text("last_login_iso").notNull(),
});

export type UserRow = typeof users.$inferSelect;
export type HouseholdProfileRow = typeof householdProfiles.$inferSelect;
export type RoutinePlanRow = typeof routinePlans.$inferSelect;
export type ActionLogRow = typeof actionLogs.$inferSelect;
export type ChatMessageRow = typeof chatMessages.$inferSelect;
