import "server-only";
import { assertRole } from "@/lib/policy";
import { prisma } from "@/lib/prisma";
import { paginationSchema } from "@/validators/users";
import { pageOf } from "./inventory-read";
import type { Actor } from "./users";

export async function listAuditLog(actor: Actor, input: unknown) {
  assertRole(actor.role, "ADMIN");
  const query = paginationSchema.omit({ role: true }).parse(input);
  const where = query.search
    ? { action: { contains: query.search, mode: "insensitive" as const } }
    : {};
  return pageOf(
    query,
    (page) =>
      prisma.auditLog.findMany({
        where,
        select: {
          id: true,
          action: true,
          entityType: true,
          entityId: true,
          createdAt: true,
          actor: { select: { name: true } },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...page,
      }),
    () => prisma.auditLog.count({ where }),
  );
}
