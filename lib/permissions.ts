import "server-only";
import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import type { Role } from "@prisma/client";
import { authOptions } from "./auth";
import { prisma } from "./prisma";
import { AppError } from "./errors";
import {
  assertPermission,
  assertRole,
  dashboardFor,
  type Permission,
} from "./policy";
import { recordIdSchema } from "@/validators/users";
export const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
} as const;
export async function currentUser() {
  const session = await getServerSession(authOptions());
  const id = recordIdSchema.safeParse(session?.user?.id);
  if (!id.success) return null;
  const user = await prisma.user.findUnique({
    where: { id: id.data },
    select: publicUserSelect,
  });
  return user?.isActive ? user : null;
}
export async function requireAuth() {
  const user = await currentUser();
  if (!user) throw new AppError(401, "UNAUTHENTICATED", "Sign in to continue.");
  return user;
}
export async function requireRole(...roles: Role[]) {
  const user = await requireAuth();
  assertRole(user.role, ...roles);
  return user;
}
export async function requirePermission(permission: Permission) {
  const user = await requireAuth();
  assertPermission(user.role, permission);
  return user;
}
export async function requireAreaAccess(areaId: string) {
  const user = await requireRole("GROUND_OFFICER");
  const id = recordIdSchema.parse(areaId);
  const assignment = await prisma.fieldAssignment.findUnique({
    where: { officerId_areaId: { officerId: user.id, areaId: id } },
    include: { area: true },
  });
  if (!assignment)
    throw new AppError(
      403,
      "AREA_FORBIDDEN",
      "This area is not assigned to you.",
    );
  return assignment;
}
export async function dashboardUser(role?: Role) {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (role && user.role !== role)
    redirect(`${dashboardFor[user.role]}?access=denied`);
  return user;
}
