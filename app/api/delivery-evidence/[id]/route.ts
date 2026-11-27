import { apiError } from "@/lib/errors";
import { requireAuth } from "@/lib/permissions";
import { downloadEvidence } from "@/services/delivery-evidence";

export async function GET(
  _: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    return await downloadEvidence(
      await requireAuth(),
      (await context.params).id,
    );
  } catch (error) {
    return apiError(error);
  }
}
