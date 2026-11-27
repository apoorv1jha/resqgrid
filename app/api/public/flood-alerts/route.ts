import { z } from "zod";
import { apiError, dataResponse } from "@/lib/errors";
import { officialFloodAlerts } from "@/services/official-flood-alerts";

const querySchema = z.object({
  district: z.string().trim().max(120),
  state: z.string().trim().max(120),
  matched: z.array(z.string().max(500)).max(12),
});

export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams;
    const { district, state, matched } = querySchema.parse({
      district: query.get("district") ?? "",
      state: query.get("state") ?? "",
      matched: query.getAll("matched"),
    });
    return dataResponse(
      await officialFloodAlerts({
        district: district ? { district, state } : undefined,
        matched,
      }),
    );
  } catch (error) {
    return apiError(error);
  }
}
