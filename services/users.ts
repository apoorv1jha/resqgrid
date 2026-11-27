import "server-only";
import { Prisma, type Role } from "@prisma/client";
import { hash } from "bcryptjs";
import { adminWriteLock, prisma } from "@/lib/prisma";
import { AppError } from "@/lib/errors";
import { assertPermission } from "@/lib/policy";
import {
  createUserSchema,
  updateUserSchema,
  recordIdSchema,
  paginationSchema,
} from "@/validators/users";
const select = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;
export type Actor = { id: string; role: Role };
async function transaction<T>(
  work: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  for (let i = 0; i < 4; i++) {
    try {
      return await prisma.$transaction(async (tx) => {
        await tx.securityState.upsert({
          where: { id: adminWriteLock },
          create: { id: adminWriteLock, revision: 1 },
          update: { revision: { increment: 1 } },
        });
        return work(tx);
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        const transient =
          error.code === "P2034" ||
          (error.code === "P2002" && error.meta?.modelName === "SecurityState");
        if (transient) {
          if (i === 3)
            throw new AppError(
              409,
              "CONFLICT",
              "Another administrator changed an account. Please retry.",
            );
          await new Promise((resolve) => setTimeout(resolve, 25 * (i + 1)));
          continue;
        }
      }
      throw error;
    }
  }
  throw new AppError(409, "CONFLICT", "Please retry this change.");
}
async function authorizeActor(tx: Prisma.TransactionClient, actor: Actor) {
  const current = await tx.user.findUnique({ where: { id: actor.id }, select });
  if (!current?.isActive)
    throw new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");
  assertPermission(current.role, "users:manage");
}
export async function listUsers(actor: Actor, input: unknown) {
  assertPermission(actor.role, "users:manage");
  const { page, pageSize, search, role } = paginationSchema.parse(input);
  const where: Prisma.UserWhereInput = {
    ...(role ? { role } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { email: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      select,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.user.count({ where }),
  ]);
  return {
    users,
    meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}
export async function createUser(actor: Actor, input: unknown) {
  assertPermission(actor.role, "users:manage");
  const { password, ...data } = createUserSchema.parse(input);
  const passwordHash = await hash(password, 12);
  return transaction(async (tx) => {
    await authorizeActor(tx, actor);
    const user = await tx.user.create({
      data: { ...data, passwordHash },
      select,
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "USER_CREATED",
        entityType: "User",
        entityId: user.id,
        metadata: { role: user.role, isActive: user.isActive },
      },
    });
    return user;
  });
}
export async function updateUser(actor: Actor, rawId: string, input: unknown) {
  assertPermission(actor.role, "users:manage");
  const id = recordIdSchema.parse(rawId);
  const { password, ...data } = updateUserSchema.parse(input);
  const passwordHash = password ? await hash(password, 12) : undefined;
  return transaction(async (tx) => {
    await authorizeActor(tx, actor);
    const before = await tx.user.findUnique({ where: { id }, select });
    if (!before) throw new AppError(404, "NOT_FOUND", "User not found.");
    if (
      before.role === "ADMIN" &&
      before.isActive &&
      ((data.role && data.role !== "ADMIN") || data.isActive === false)
    ) {
      if (
        (await tx.user.count({ where: { role: "ADMIN", isActive: true } })) <= 1
      )
        throw new AppError(
          409,
          "LAST_ADMIN",
          "Keep at least one active administrator.",
        );
    }
    const user = await tx.user.update({
      where: { id },
      data: { ...data, ...(passwordHash ? { passwordHash } : {}) },
      select,
    });
    const changes: { action: string; metadata: Prisma.InputJsonObject }[] = [];
    if (before.role !== user.role)
      changes.push({
        action: "USER_ROLE_CHANGED",
        metadata: { before: before.role, after: user.role },
      });
    if (before.isActive !== user.isActive)
      changes.push({
        action: user.isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
        metadata: { before: before.isActive, after: user.isActive },
      });
    changes.push({
      action: "USER_UPDATED",
      metadata: {
        fields: Object.keys(data),
        passwordChanged: Boolean(password),
      },
    });
    for (const change of changes)
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          entityType: "User",
          entityId: id,
          ...change,
        },
      });
    return user;
  });
}
