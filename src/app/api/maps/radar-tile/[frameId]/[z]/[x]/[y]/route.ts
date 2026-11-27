import { NextResponse } from "next/server";
import { getServerConfig } from "@/config/server.config";
import { NotFoundError, ValidationError } from "@/errors";
import { createApiHandler } from "@/server/http";
import { resolveAllowlistedRadarTileUrl } from "@/server/providers/radar/radar.provider";

interface RadarTileParams {
  frameId: string;
  z: string;
  x: string;
  y: string;
}

// 1x1 transparent PNG returned cleanly if upstream RainViewer tile CDN is temporarily unreachable
const TRANSPARENT_PNG_1X1 = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0,
  0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120,
  156, 99, 96, 0, 0, 0, 2, 0, 1, 226, 33, 188, 51, 0, 0, 0, 0, 73, 69, 78, 68,
  174, 66, 96, 130,
]);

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
 * SSRF-proof proxy for RainViewer Universal Blue (`256/{z}/{x}/{y}/2/1_1.png`) precipitation tiles.
 * Looks up `frameId` strictly against server-cached RainViewer `past` frames and enforces `0 <= z <= 7`.
 */
export const GET = createApiHandler<Request, RadarTileParams>(
  {
    routeName: "api-maps-radar-tile",
    fallbackErrorMessage: "Failed to proxy precipitation radar tile.",
  },
  async (_request, { params }) => {
    const { frameId } = params;
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(frameId)) {
      throw new ValidationError("Radar frameId format is invalid.");
    }

    const z = parseTileCoordinate(params.z, "z");
    const x = parseTileCoordinate(params.x, "x");
    const y = parseTileCoordinate(params.y, "y");

    if (z > 7) {
      throw new ValidationError("Radar tile zoom 'z' must be between 0 and 7.");
    }

    const maxTileIndex = (1 << z) - 1;
    if (x > maxTileIndex || y > maxTileIndex) {
      throw new ValidationError(
        `Tile coordinates (${x}, ${y}) are out of range for zoom level ${z}.`
      );
    }

    const baseFrameUrl = resolveAllowlistedRadarTileUrl(frameId);
    if (!baseFrameUrl) {
      throw new NotFoundError(`Radar frame '${frameId}' was not found or has expired.`);
    }

    const { radar } = getServerConfig();
    const upstreamUrl = `${baseFrameUrl}/256/${z}/${x}/${y}/2/1_1.png`;

    try {
      const upstreamRes = await fetch(upstreamUrl, {
        signal: AbortSignal.timeout(radar.fetchTimeoutMs),
      });

      if (upstreamRes.status === 404 || upstreamRes.status === 204) {
        return new NextResponse(null, {
          status: 204,
          headers: { "Cache-Control": "public, max-age=300" },
        });
      }

      if (!upstreamRes.ok) {
        return new NextResponse(TRANSPARENT_PNG_1X1, {
          status: 200,
          headers: {
            "Content-Type": "image/png",
            "Cache-Control": "no-store",
            "X-Radar-Fallback": "upstream-error",
          },
        });
      }

      const tileBuffer = await upstreamRes.arrayBuffer();
      return new NextResponse(tileBuffer, {
        status: 200,
        headers: {
          "Content-Type": upstreamRes.headers.get("content-type") ?? "image/png",
          "Cache-Control": "public, max-age=600",
        },
      });
    } catch {
      return new NextResponse(TRANSPARENT_PNG_1X1, {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "no-store",
          "X-Radar-Fallback": "unavailable",
        },
      });
    }
  }
);
