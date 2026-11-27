import "server-only";
import { Prisma, type Role } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { assertRole } from "@/lib/policy";
import { adminWriteLock, prisma } from "@/lib/prisma";
import type { Actor } from "./users";

export async function lockedWrite<T>(
  actor: Actor,
  role: Role,
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  assertRole(actor.role, role);
  for (let attempt = 0; ; attempt++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          // Lock before taking any inventory reads. Catalog changes and stock posting
          // share this lock, preventing write skew during deactivation and tracking changes.
          await tx.securityState.upsert({
            where: { id: adminWriteLock },
            create: { id: adminWriteLock, revision: 1 },
            update: { revision: { increment: 1 } },
          });
          const current = await tx.user.findUnique({
            where: { id: actor.id },
            select: { isActive: true, role: true },
          });
          if (!current?.isActive)
            throw new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");
          assertRole(current.role, role);
          return work(tx);
        },
        { timeout: 15_000 },
      );
    } catch (error) {
      const retryable =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2034" ||
          (error.code === "P2002" &&
            error.meta?.modelName === "SecurityState"));
      if (!retryable) throw error;
      if (attempt === 5)
        throw new AppError(
          409,
          "INVENTORY_BUSY",
          "Inventory changed concurrently. Retry your request.",
        );
      const delay = 20 * 2 ** attempt + Math.random() * 25;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

export function audit(
  tx: Prisma.TransactionClient,
  actor: Pick<Actor, "id">,
  action: string,
  entityType: string,
  entityId: string,
  metadata: Prisma.InputJsonObject,
) {
  return tx.auditLog.create({
    data: { actorId: actor.id, action, entityType, entityId, metadata },
  });
}
