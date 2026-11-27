import { apiError, dataResponse } from "@/lib/errors";
import { requireRole } from "@/lib/permissions";
import { mutationBody } from "@/lib/request";
import { reclusterRescueDemand } from "@/services/rescue-demand";

export async function POST(request: Request) {
  try {
    const actor = await requireRole("AUTHORITY");
    const result = await reclusterRescueDemand(actor, await mutationBody(request));
    return dataResponse(result);
  } catch (error) {
    return apiError(error);
  }
}
