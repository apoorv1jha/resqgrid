import "server-only";
import type { Role } from "@prisma/client";
import { apiError, dataResponse } from "@/lib/errors";
import { requireRole } from "@/lib/permissions";
import { mutationBody } from "@/lib/request";
import type { Actor } from "@/services/users";

type Result = Promise<{ data: unknown; replayed: boolean }>;
type Context = { params: Promise<{ id: string }> };

async function writeAction(
  request: Request,
  role: Role,
  status: number,
  write: (actor: Actor, key: unknown, input: unknown) => Result,
) {
  try {
    const actor = await requireRole(role);
    const { data, replayed } = await write(
      actor,
      request.headers.get("idempotency-key"),
      await mutationBody(request),
    );
    return dataResponse(data, replayed ? 200 : status, { replayed });
  } catch (error) {
    return apiError(error);
  }
}

export function newDispatchRoute(
  write: (actor: Actor, key: unknown, input: unknown) => Result,
) {
  return (request: Request) => writeAction(request, "AUTHORITY", 201, write);
}

export function deliveryActionRoute(
  role: Role,
  write: (actor: Actor, id: string, key: unknown, input: unknown) => Result,
  status = 200,
) {
  return async (request: Request, context: Context) =>
    writeAction(request, role, status, async (actor, key, input) =>
      write(actor, (await context.params).id, key, input),
    );
}
