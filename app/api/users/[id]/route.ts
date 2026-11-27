import { requirePermission, publicUserSelect } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { dataResponse, apiError, AppError } from "@/lib/errors";
import { updateUser } from "@/services/users";
import { mutationBody } from "@/lib/request";
import { recordIdSchema } from "@/validators/users";
type Context = { params: Promise<{ id: string }> };
export async function GET(_: Request, context: Context) {
  try {
    await requirePermission("users:manage");
    const id = recordIdSchema.parse((await context.params).id);
    const user = await prisma.user.findUnique({
      where: { id },
      select: publicUserSelect,
    });
    if (!user) throw new AppError(404, "NOT_FOUND", "User not found.");
    return dataResponse(user);
  } catch (e) {
    return apiError(e);
  }
}
export async function PATCH(request: Request, context: Context) {
  try {
    const actor = await requirePermission("users:manage");
    const { id } = await context.params;
    return dataResponse(
      await updateUser(actor, id, await mutationBody(request)),
    );
  } catch (e) {
    return apiError(e);
  }
}
