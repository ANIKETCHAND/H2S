import { getServerConfig } from "@/config/server.config";
import { createApiHandler, jsonOk } from "@/server/http";
import { MapsConfigResponseSchema } from "@/types/contracts";

/**
 * Exposes client-safe interactive map configuration (`browserApiKey` ONLY from explicit
 * `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`; never exposes server-only `GOOGLE_MAPS_API_KEY`).
 */
export const GET = createApiHandler<Request | undefined>(
  {
    routeName: "api-maps-config",
    fallbackErrorMessage: "Failed to load map configuration.",
  },
  async () => {
    const { maps } = getServerConfig();
    return jsonOk(
      MapsConfigResponseSchema.parse({
        interactiveGoogleMaps: maps.interactiveGoogleMaps,
        browserApiKey: maps.browserApiKey,
        heatmapTileProxyPath: maps.heatmapTileProxyPath,
      }),
      { headers: { "Cache-Control": "no-store" } }
    );
  }
);
