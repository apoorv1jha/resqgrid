import { apiError, dataResponse } from "@/lib/errors";
import { requireAuth } from "@/lib/permissions";
import { operatorRescueDemandData } from "@/services/rescue-demand";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const actor = await requireAuth();
    const params = new URL(request.url).searchParams;
    const district = params.get("district") || undefined;
    const includeResolved = params.get("includeResolved") === "true";
    const data = await operatorRescueDemandData(actor, {
      district,
      includeResolved,
    });
    return dataResponse(data);
  } catch (error) {
    return apiError(error);
  }
}
