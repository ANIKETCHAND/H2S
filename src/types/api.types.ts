import { z } from "zod";
import { AqiStandardSchema } from "./air-quality.types";

export interface HealthStatus {
  ok: boolean;
  database: boolean;
  aiConfigured: boolean;
  mapsConfigured: boolean;
  googleOAuthConfigured?: boolean;
  timestampIso: string;
}

export const MapsConfigResponseSchema = z.object({
  interactiveGoogleMaps: z.boolean(),
  browserApiKey: z.string().nullable(),
  heatmapTileProxyPath: z.literal("/api/maps/aq-tile"),
});
export type MapsConfigResponse = z.infer<typeof MapsConfigResponseSchema>;

export const RadarFrameSchema = z.object({
  frameId: z.string().min(1),
  timestampUnix: z.number().int().nonnegative(),
  timestampIso: z.string().min(1),
  label: z.string().min(1),
  kind: z.literal("past"),
  tileProxyTemplate: z.string().min(1),
  maxZoom: z.number().int().min(0).max(7),
});
export type RadarFrame = z.infer<typeof RadarFrameSchema>;

export const RadarGridCellStepSchema = z.object({
  timestampIso: z.string().min(1),
  hourLabel: z.string().min(1),
  pm25: z.number().nonnegative(),
  usEpaAqi: z.number().int().nonnegative(),
  windSpeedKmh: z.number().nonnegative(),
  windDirectionDeg: z.number().min(0).max(360),
  temperatureC: z.number(),
  cloudCoverPct: z.number().min(0).max(100),
  precipitationMm: z.number().nonnegative(),
});
export type RadarGridCellStep = z.infer<typeof RadarGridCellStepSchema>;

export const RadarGridCellSchema = z.object({
  cellId: z.string().min(1),
  row: z.number().int().min(0).max(2),
  col: z.number().int().min(0).max(2),
  label: z.string().min(1),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  timeline: z.array(RadarGridCellStepSchema),
});
export type RadarGridCell = z.infer<typeof RadarGridCellSchema>;

export const RadarGridResponseSchema = z.object({
  centerLat: z.number().min(-90).max(90),
  centerLon: z.number().min(-180).max(180),
  generatedAtIso: z.string().min(1),
  source: z.enum(["live", "partial-fallback", "deterministic-fallback"]),
  rainViewerAvailable: z.boolean(),
  rainViewerAttribution: z.string().min(1),
  rainViewerNote: z.string().min(1),
  radarFrames: z.array(RadarFrameSchema),
  timelineTimestamps: z.array(z.string().min(1)),
  timelineLabels: z.array(z.string().min(1)),
  gridCells: z.array(RadarGridCellSchema).length(9),
});
export type RadarGridResponse = z.infer<typeof RadarGridResponseSchema>;

export const GenerateRoutineRequestSchema = z
  .object({
    profileId: z.string().trim().min(1),
    standard: AqiStandardSchema.optional(),
    city: z.string().trim().min(1).max(120).optional(),
    lat: z.number().min(-90).max(90).optional(),
    lon: z.number().min(-180).max(180).optional(),
  })
  .refine(
    (val) =>
      (val.lat === undefined && val.lon === undefined) ||
      (val.lat !== undefined && val.lon !== undefined),
    {
      message: "Both lat and lon must be provided together.",
    }
  );
export type GenerateRoutineRequest = z.infer<typeof GenerateRoutineRequestSchema>;
