import { apiError, dataResponse } from "@/lib/errors";
import { requireRole } from "@/lib/permissions";
import { mutationBody } from "@/lib/request";
import { updateCitizenRequestStatus } from "@/services/rescue-demand";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requireRole("AUTHORITY", "GROUND_OFFICER");
    const { id } = await context.params;
    const result = await updateCitizenRequestStatus(
      actor,
      id,
      await mutationBody(request),
    );
    return dataResponse(result);
  } catch (error) {
    return apiError(error);
  }
}
