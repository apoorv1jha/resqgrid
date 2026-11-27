import { apiError, dataResponse } from "@/lib/errors";
import { requireRole } from "@/lib/permissions";
import { mutationBody } from "@/lib/request";
import { createClusterDeploymentPlan } from "@/services/rescue-demand";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const actor = await requireRole("AUTHORITY");
    const { id } = await context.params;
    const result = await createClusterDeploymentPlan(
      actor,
      id,
      await mutationBody(request),
    );
    return dataResponse(result, 201);
  } catch (error) {
    return apiError(error);
  }
}
