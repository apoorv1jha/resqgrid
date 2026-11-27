import { z } from "zod";
import { apiError, dataResponse } from "@/lib/errors";
import { mutationBody } from "@/lib/request";
import type { Point } from "@/lib/flood-alerts/cap";
import { resolveDistrict } from "@/lib/flood-alerts/districts";
import { officialFloodAlerts } from "@/services/official-flood-alerts";

const location = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

export async function POST(request: Request) {
  try {
    const { longitude, latitude } = location.parse(await mutationBody(request));
    const point: Point = [longitude, latitude];
    const district = await resolveDistrict(point).catch(() => null);
    const feed = await officialFloodAlerts({
      point,
      district: district ?? undefined,
    });
    return dataResponse({ district, feed });
  } catch (error) {
    return apiError(error);
  }
}
