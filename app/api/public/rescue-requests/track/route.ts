import { apiError, dataResponse } from "@/lib/errors";
import { trackCitizenRescueRequest } from "@/services/rescue-demand";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const code = new URL(request.url).searchParams.get("code") ?? "";
    const result = await trackCitizenRescueRequest(code);
    return dataResponse(result);
  } catch (error) {
    return apiError(error);
  }
}
