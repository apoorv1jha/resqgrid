import { apiError, dataResponse } from "@/lib/errors";
import { requireRole } from "@/lib/permissions";
import { uploadEvidence } from "@/services/delivery-evidence";

export async function POST(request: Request) {
  try {
    return dataResponse(
      await uploadEvidence(await requireRole("GROUND_OFFICER"), request),
      201,
    );
  } catch (error) {
    return apiError(error);
  }
}
