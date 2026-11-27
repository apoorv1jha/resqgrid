import "server-only";
import { apiError, dataResponse } from "@/lib/errors";
import { requireAuth, requireRole } from "@/lib/permissions";
import { mutationBody } from "@/lib/request";
import type { Actor } from "@/services/users";

type RouteContext = { params: Promise<{ id: string }> };
type Page = { data: unknown; meta: unknown };

export function inventoryList(
  read: (actor: Actor, query: unknown) => Promise<Page>,
) {
  return async (request: Request) => {
    try {
      const actor = await requireAuth();
      const { data, meta } = await read(
        actor,
        Object.fromEntries(new URL(request.url).searchParams),
      );
      return dataResponse(data, 200, meta);
    } catch (error) {
      return apiError(error);
    }
  };
}

export function inventoryDetail(
  read: (actor: Actor, id: string) => Promise<unknown>,
) {
  return async (_: Request, context: RouteContext) => {
    try {
      const actor = await requireAuth();
      return dataResponse(await read(actor, (await context.params).id));
    } catch (error) {
      return apiError(error);
    }
  };
}

export function inventoryCreate(
  write: (actor: Actor, body: unknown) => Promise<unknown>,
) {
  return async (request: Request) => {
    try {
      const actor = await requireRole("ADMIN");
      return dataResponse(await write(actor, await mutationBody(request)), 201);
    } catch (error) {
      return apiError(error);
    }
  };
}

export function inventoryPatch(
  write: (actor: Actor, id: string, body: unknown) => Promise<unknown>,
) {
  return async (request: Request, context: RouteContext) => {
    try {
      const actor = await requireRole("ADMIN");
      return dataResponse(
        await write(
          actor,
          (await context.params).id,
          await mutationBody(request),
        ),
      );
    } catch (error) {
      return apiError(error);
    }
  };
}

export function inventoryStockPost(
  write: (
    actor: Actor,
    key: unknown,
    body: unknown,
  ) => Promise<{ transaction: unknown; replayed: boolean }>,
) {
  return async (request: Request) => {
    try {
      const actor = await requireRole("ADMIN");
      const { transaction, replayed } = await write(
        actor,
        request.headers.get("idempotency-key"),
        await mutationBody(request),
      );
      return dataResponse(transaction, replayed ? 200 : 201, { replayed });
    } catch (error) {
      return apiError(error);
    }
  };
}
