import type { NextRequest } from "next/server";
import { ValidationError } from "@/errors";
import { getAirQualityReport } from "@/lib/services/air-quality";
import { createApiHandler, jsonOk } from "@/server/http";
import { lookupRateLimiter, sanitizeCityQuery } from "@/server/security";
import { AqiStandardSchema } from "@/types/contracts";

export const GET = createApiHandler<NextRequest>(
  {
    routeName: "api-air-quality",
    fallbackErrorMessage: "Failed to fetch air quality telemetry.",
    rateLimiter: lookupRateLimiter,
  },
  async (request) => {
    const params = request.nextUrl.searchParams;
    const rawStandard = params.get("standard")?.trim();
    const standard = rawStandard ? AqiStandardSchema.parse(rawStandard) : "US_EPA";

    const rawCity = params.get("city")?.trim();
    const rawLat = params.get("lat")?.trim();
    const rawLon = params.get("lon")?.trim();

    if (rawLat !== undefined || rawLon !== undefined) {
      if (!rawLat || !rawLon) {
        throw new ValidationError(
          "Both 'lat' and 'lon' query parameters are required together."
        );
      }
      const lat = Number(rawLat);
      const lon = Number(rawLon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        throw new ValidationError(
          "Query parameters 'lat' and 'lon' must be valid numbers."
        );
      }

      const cleanCityLabel =
        rawCity && rawCity.length > 0 ? sanitizeCityQuery(rawCity) : undefined;

      const report = await getAirQualityReport({
        lat,
        lon,
        cityLabel: cleanCityLabel,
        standard,
      });
      return jsonOk(report);
    }

    if (!rawCity) {
      throw new ValidationError("Provide either '?city=...' or '?lat=...&lon=...'.");
    }

    const report = await getAirQualityReport({
      city: rawCity,
      standard,
    });
    return jsonOk(report);
  }
);
