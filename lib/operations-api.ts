import "server-only";
import type { Role } from "@prisma/client";
import { apiError, dataResponse } from "@/lib/errors";
import { requireAuth, requireRole } from "@/lib/permissions";
import { mutationBody } from "@/lib/request";
import type { Actor } from "@/services/users";

type Context = { params: Promise<{ id: string }> };
type Reader = (
  actor: Actor,
  id: string,
  query: unknown,
) => Promise<{ data: unknown; meta: unknown }>;
type Writer = (actor: Actor, id: string, input: unknown) => Promise<unknown>;

function queryFrom(request: Request) {
  return Object.fromEntries(new URL(request.url).searchParams);
}

export function scopedList(read: Reader) {
  return async (request: Request, context: Context) => {
    try {
      const { data, meta } = await read(
        await requireAuth(),
        (await context.params).id,
        queryFrom(request),
      );
      return dataResponse(data, 200, meta);
    } catch (error) {
      return apiError(error);
    }
  };
}

export function operationalSummary(
  read: (actor: Actor, query: unknown) => Promise<unknown>,
) {
  return async (request: Request) => {
    try {
      return dataResponse(await read(await requireAuth(), queryFrom(request)));
    } catch (error) {
      return apiError(error);
    }
  };
}

export function operationalCreate(
  role: Role,
  write: (actor: Actor, input: unknown) => Promise<unknown>,
) {
  return async (request: Request) => {
    try {
      const actor = await requireRole(role);
      return dataResponse(await write(actor, await mutationBody(request)), 201);
    } catch (error) {
      return apiError(error);
    }
  };
}

export function operationalWrite(role: Role, write: Writer, status = 200) {
  return async (request: Request, context: Context) => {
    try {
      const actor = await requireRole(role);
      return dataResponse(
        await write(
          actor,
          (await context.params).id,
          await mutationBody(request),
        ),
        status,
      );
    } catch (error) {
      return apiError(error);
    }
  };
}

export function allocationWriteRoute(
  write: (
    actor: Actor,
    id: string,
    key: unknown,
    input: unknown,
  ) => Promise<{ allocation: unknown; replayed: boolean }>,
  status = 200,
) {
  return async (
    request: Request,
    context: { params: Promise<{ id?: string }> },
  ) => {
    try {
      const actor = await requireRole("AUTHORITY");
      const { allocation, replayed } = await write(
        actor,
        (await context.params)?.id ?? "",
        request.headers.get("idempotency-key"),
        await mutationBody(request),
      );
      return dataResponse(allocation, replayed ? 200 : status, { replayed });
    } catch (error) {
      return apiError(error);
    }
  };
}
