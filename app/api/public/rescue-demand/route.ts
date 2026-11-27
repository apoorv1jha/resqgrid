import { apiError, dataResponse } from "@/lib/errors";
import { publicRescueDemandOverview } from "@/services/rescue-demand";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return dataResponse(await publicRescueDemandOverview());
  } catch (error) {
    return apiError(error);
  }
}
