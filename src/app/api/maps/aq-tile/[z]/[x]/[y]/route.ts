import { NextResponse } from "next/server";
import { getServerConfig } from "@/config/server.config";
import { ExternalServiceError, ValidationError } from "@/errors";
import { createApiHandler } from "@/server/http";

interface TileParams {
  z: string;
  x: string;
  y: string;
}

function parseTileCoordinate(raw: string, label: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new ValidationError(`Tile coordinate '${label}' must be a non-negative integer.`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ValidationError(`Tile coordinate '${label}' is invalid.`);
  }
  return value;
}

/**
 * Server-side proxy for Google Maps Air Quality `UAQI_RED_GREEN` heatmap tiles,
 * keeping `GOOGLE_MAPS_API_KEY` strictly on the server.
 */
export const GET = createApiHandler<Request, TileParams>(
  {
    routeName: "api-maps-aq-tile",
    fallbackErrorMessage: "Failed to proxy air quality heatmap tile.",
  },
  async (_request, { params }) => {
    const z = parseTileCoordinate(params.z, "z");
    const x = parseTileCoordinate(params.x, "x");
    const y = parseTileCoordinate(params.y, "y");

    if (z > 16) {
      throw new ValidationError("Tile zoom 'z' must be between 0 and 16.");
    }

    const maxTileIndex = (1 << z) - 1;
    if (x > maxTileIndex || y > maxTileIndex) {
      throw new ValidationError(
        `Tile coordinates (${x}, ${y}) are out of range for zoom level ${z}.`
      );
    }

    const { airQuality, maps, urls } = getServerConfig();
    if (!maps.serverApiKey) {
      return NextResponse.json(
        {
          error:
            "Google Air Quality heatmap tiles require GOOGLE_MAPS_API_KEY on the server.",
          code: "MAPS_TILE_UNCONFIGURED",
        },
        {
          status: 404,
          headers: { "Cache-Control": "no-store" },
        }
      );
    }

    const upstreamUrl = `${urls.googleAirQualityHeatmapTiles}/UAQI_RED_GREEN/heatmapTiles/${z}/${x}/${y}?key=${encodeURIComponent(
      maps.serverApiKey
    )}`;

    const upstreamRes = await fetch(upstreamUrl, {
      signal: AbortSignal.timeout(airQuality.fetchTimeoutMs),
    });

    if (upstreamRes.status === 404 || upstreamRes.status === 204) {
      return new NextResponse(null, {
        status: 204,
        headers: { "Cache-Control": "public, max-age=300" },
      });
    }

    if (!upstreamRes.ok) {
      throw new ExternalServiceError(
        `Google Air Quality tile upstream responded with HTTP ${upstreamRes.status}.`
      );
    }

    const tileBuffer = await upstreamRes.arrayBuffer();
    return new NextResponse(tileBuffer, {
      status: 200,
      headers: {
        "Content-Type": upstreamRes.headers.get("content-type") ?? "image/png",
        "Cache-Control": "public, max-age=900",
      },
    });
  }
);
