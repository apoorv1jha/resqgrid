import { apiError, dataResponse } from "@/lib/errors";
import { requireAuth } from "@/lib/permissions";
import { inventorySummary } from "@/services/inventory-read";

export async function GET() {
  try {
    return dataResponse(await inventorySummary(await requireAuth()));
  } catch (error) {
    return apiError(error);
  }
}
