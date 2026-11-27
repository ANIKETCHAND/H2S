import type { NextRequest } from "next/server";
import { ValidationError } from "@/errors";
import { createApiHandler, jsonOk } from "@/server/http";
import { getRadarGridData } from "@/server/providers/radar/radar.provider";

/**
 * Returns regional 3x3 PM2.5/wind/temperature/cloud forecast timeline (`Now .. +24h`)
 * alongside RainViewer past precipitation radar frames referenced via opaque `frameId`.
 */
export const GET = createApiHandler<NextRequest>(
  {
    routeName: "api-maps-radar",
    fallbackErrorMessage: "Failed to load regional radar and plume telemetry.",
  },
  async (request) => {
    const params = request.nextUrl.searchParams;
    const rawLat = params.get("lat")?.trim();
    const rawLon = params.get("lon")?.trim();

    if (!rawLat || !rawLon) {
      throw new ValidationError("Both 'lat' and 'lon' query parameters are required.");
    }

    const lat = Number(rawLat);
    const lon = Number(rawLon);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      throw new ValidationError(
        "Latitude must be [-90, 90] and longitude [-180, 180]."
      );
    }

    const payload = await getRadarGridData(lat, lon);
    return jsonOk(payload, {
      headers: { "Cache-Control": "public, max-age=300" },
    });
  }
);
