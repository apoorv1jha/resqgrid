export const dynamic = "force-dynamic";
import { requireAuth } from "@/lib/permissions";
import { dataResponse, apiError } from "@/lib/errors";
export async function GET() {
  try {
    return dataResponse(await requireAuth());
  } catch (e) {
    return apiError(e);
  }
}
