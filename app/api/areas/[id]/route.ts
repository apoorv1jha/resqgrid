import { requireAreaAccess } from "@/lib/permissions";
import { dataResponse, apiError } from "@/lib/errors";
export async function GET(
  _: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    return dataResponse(
      (await requireAreaAccess((await context.params).id)).area,
    );
  } catch (e) {
    return apiError(e);
  }
}
