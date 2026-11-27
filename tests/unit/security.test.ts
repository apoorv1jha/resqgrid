import { describe, expect, test } from "bun:test";
import { assertRole, assertPermission, dashboardFor } from "../../lib/policy";
import {
  createUserSchema,
  updateUserSchema,
  paginationSchema,
  recordIdSchema,
} from "../../validators/users";
describe("access policy", () => {
  test("admin can access admin dashboard", () =>
    expect(() => assertRole("ADMIN", "ADMIN")).not.toThrow());
  test("authority cannot access admin dashboard", () =>
    expect(() => assertRole("AUTHORITY", "ADMIN")).toThrow());
  test("officer cannot access authority dashboard", () =>
    expect(() => assertRole("GROUND_OFFICER", "AUTHORITY")).toThrow());
  test("only admin can manage users", () => {
    for (const role of ["AUTHORITY", "GROUND_OFFICER"] as const)
      expect(() => assertPermission(role, "users:manage")).toThrow();
  });
  test("role dashboards are explicit", () =>
    expect(dashboardFor).toEqual({
      ADMIN: "/admin",
      AUTHORITY: "/authority",
      GROUND_OFFICER: "/officer",
    }));
});
describe("input boundaries", () => {
  const user = {
    name: "Test User",
    email: "user@test.example",
    password: "Strong-test-password",
    role: "AUTHORITY",
  };
  test("normalizes account email", () =>
    expect(
      createUserSchema.parse({ ...user, email: "USER@test.example" }).email,
    ).toBe("user@test.example"));
  test("rejects privilege fields and empty updates", () => {
    expect(
      createUserSchema.safeParse({ ...user, passwordHash: "injected" }).success,
    ).toBe(false);
    expect(updateUserSchema.safeParse({}).success).toBe(false);
  });
  test("partial updates never implicitly reactivate an account", () =>
    expect(updateUserSchema.parse({ role: "AUTHORITY" })).toEqual({
      role: "AUTHORITY",
    }));
  test("rejects bcrypt truncation", () =>
    expect(
      createUserSchema.safeParse({ ...user, password: "🔐".repeat(30) })
        .success,
    ).toBe(false));
  test("bounds pagination and record UUIDs", () => {
    expect(paginationSchema.safeParse({ pageSize: 1000 }).success).toBe(false);
    expect(recordIdSchema.safeParse("invalid").success).toBe(false);
    expect(recordIdSchema.parse("AAAAAAAA-AAAA-4AAA-AAAA-AAAAAAAAAAAA")).toBe(
      "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa",
    );
  });
});
