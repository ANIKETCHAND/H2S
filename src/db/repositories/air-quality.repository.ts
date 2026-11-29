import type { AirQualityReport } from "@/types/contracts";
import { ensureDbInitialized } from "../bootstrap";
import { getDbClient } from "../client";

const SNAPSHOT_RETENTION_MS = 24 * 60 * 60 * 1000;
const MAX_STORED_SNAPSHOTS = 100;

/**
 * Upserts the latest snapshot per `cache_key` and prunes stale/excess rows atomically
 * so `air_quality_snapshots` stays strictly bounded.
 */
export async function saveAirQualitySnapshot(
  report: AirQualityReport
): Promise<void> {
  await ensureDbInitialized();
  const client = getDbClient();
  const cacheKey = `${report.lat.toFixed(2)},${report.lon.toFixed(2)}`;
  const snapshotId = `aq-${cacheKey}`;
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const cutoffIso = new Date(nowMs - SNAPSHOT_RETENTION_MS).toISOString();
  const payloadJson = JSON.stringify(report);

  await client.batch(
    [
      {
        sql: "DELETE FROM air_quality_snapshots WHERE cache_key = ? AND id != ?",
        args: [cacheKey, snapshotId],
      },
      {
        sql: `INSERT INTO air_quality_snapshots (
          id, cache_key, city, country, lat, lon, standard, source, aqi,
          payload_json, observed_at_iso, created_at_iso
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          city = excluded.city,
          country = excluded.country,
          lat = excluded.lat,
          lon = excluded.lon,
          standard = excluded.standard,
          source = excluded.source,
          aqi = excluded.aqi,
          payload_json = excluded.payload_json,
          observed_at_iso = excluded.observed_at_iso,
          created_at_iso = excluded.created_at_iso`,
        args: [
          snapshotId,
          cacheKey,
          report.city,
          report.country,
          report.lat,
          report.lon,
          report.standard,
          report.source,
          report.aqi,
          payloadJson,
          report.observedAtIso,
          nowIso,
        ],
      },
      {
        sql: "DELETE FROM air_quality_snapshots WHERE created_at_iso < ?",
        args: [cutoffIso],
      },
      {
        sql: `DELETE FROM air_quality_snapshots
          WHERE id NOT IN (
            SELECT id FROM air_quality_snapshots
            ORDER BY created_at_iso DESC
            LIMIT ?
          )`,
        args: [MAX_STORED_SNAPSHOTS],
      },
    ],
    "write"
  );
}
