import type { Role } from "@prisma/client";
import { AppError } from "./errors";
export const dashboardFor: Record<Role, string> = {
  ADMIN: "/admin",
  AUTHORITY: "/authority",
  GROUND_OFFICER: "/officer",
};
export const roleLabels: Record<Role, string> = {
  ADMIN: "Administrator",
  AUTHORITY: "Authority",
  GROUND_OFFICER: "Ground officer",
};
export type Permission = "users:manage" | "areas:assigned" | "operations:view";
const grants: Record<Role, readonly Permission[]> = {
  ADMIN: ["users:manage"],
  AUTHORITY: ["operations:view"],
  GROUND_OFFICER: ["areas:assigned"],
};
export function assertRole(role: Role, ...allowed: Role[]) {
  if (!allowed.includes(role))
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to access this resource.",
    );
}
export function assertPermission(role: Role, permission: Permission) {
  if (!grants[role].includes(permission))
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
}
