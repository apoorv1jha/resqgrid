import { requirePermission } from "@/lib/permissions";
import { dataResponse, apiError } from "@/lib/errors";
import { listUsers, createUser } from "@/services/users";
import { mutationBody } from "@/lib/request";
export async function GET(request: Request) {
  try {
    const actor = await requirePermission("users:manage");
    const { users, meta } = await listUsers(
      actor,
      Object.fromEntries(new URL(request.url).searchParams),
    );
    return dataResponse(users, 200, meta);
  } catch (e) {
    return apiError(e);
  }
}
export async function POST(request: Request) {
  try {
    const actor = await requirePermission("users:manage");
    return dataResponse(
      await createUser(actor, await mutationBody(request)),
      201,
    );
  } catch (e) {
    return apiError(e);
  }
}
