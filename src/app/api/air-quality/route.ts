import { NextRequest, NextResponse } from "next/server";
import { ValidationError, toSafeErrorPayload } from "@/lib/security/sanitize";
import { getAirQualityReport } from "@/lib/services/air-quality";
import { AqiStandardSchema } from "@/types/contracts";

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const params = request.nextUrl.searchParams;
    const rawStandard = params.get("standard")?.trim();
    const standard = rawStandard
      ? AqiStandardSchema.parse(rawStandard)
      : "US_EPA";

    const rawCity = params.get("city")?.trim();
    const rawLat = params.get("lat")?.trim();
    const rawLon = params.get("lon")?.trim();

    if (rawLat !== undefined || rawLon !== undefined) {
      if (!rawLat || !rawLon) {
        throw new ValidationError("Both 'lat' and 'lon' query parameters are required together.");
      }
      const lat = Number(rawLat);
      const lon = Number(rawLon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        throw new ValidationError("Query parameters 'lat' and 'lon' must be valid numbers.");
      }

      const report = await getAirQualityReport({
        lat,
        lon,
        cityLabel: rawCity || undefined,
        standard,
      });
      return NextResponse.json(report);
    }

    if (!rawCity) {
      throw new ValidationError("Provide either '?city=...' or '?lat=...&lon=...'.");
    }

    const report = await getAirQualityReport({
      city: rawCity,
      standard,
    });
    return NextResponse.json(report);
  } catch (error) {
    const safe = toSafeErrorPayload(error, "Failed to fetch air quality telemetry.");
    return NextResponse.json(safe.body, { status: safe.status });
  }
}
