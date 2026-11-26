import crypto from "node:crypto";
import type { AirQualityReport } from "@/types/contracts";
import { ensureDbInitialized } from "../bootstrap";
import { getDb } from "../client";
import { airQualitySnapshots } from "../schema";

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
