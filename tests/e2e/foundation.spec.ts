import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";
import { randomBytes } from "node:crypto";
import { origin } from "./origin";
const db = new PrismaClient();
const credentials = {
  ADMIN: {
    email: process.env.SEED_ADMIN_EMAIL!,
    password: process.env.SEED_ADMIN_PASSWORD!,
    path: "/admin",
  },
  AUTHORITY: {
    email: process.env.SEED_AUTHORITY_EMAIL!,
    password: process.env.SEED_AUTHORITY_PASSWORD!,
    path: "/authority",
  },
  GROUND_OFFICER: {
    email: process.env.SEED_OFFICER_EMAIL!,
    password: process.env.SEED_OFFICER_PASSWORD!,
    path: "/officer",
  },
};
async function login(page: Page, role: keyof typeof credentials) {
  const c = credentials[role];
  await page.goto("/login");
  await page.getByLabel("Work email", { exact: true }).fill(c.email);
  await page.getByLabel("Password", { exact: true }).fill(c.password);
  await page.getByRole("button", { name: "Sign in to workspace" }).click();
  await expect(page).toHaveURL(new RegExp(`${c.path}$`));
  await expect(page.getByRole("main")).toBeVisible();
}
async function apiLogin(
  context: BrowserContext,
  role: keyof typeof credentials,
) {
  const csrf = await (await context.request.get("/api/auth/csrf")).json();
  const c = credentials[role];
  const result = await context.request.post("/api/auth/callback/credentials", {
    form: {
      ...c,
      csrfToken: csrf.csrfToken,
      callbackUrl: origin,
      json: "true",
    },
  });
  expect(result.ok()).toBeTruthy();
}
test("health confirms a real database connection", async ({ request }) => {
  const response = await request.get("/api/health");
  expect(response.status()).toBe(200);
  expect((await response.json()).data.database).toBe("connected");
});
test.afterAll(async () => db.$disconnect());
test("sign-in stays disabled before hydration and uses a POST fallback", async ({
  browser,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto("/login");
    await expect(page.getByLabel("Work email", { exact: true })).toBeDisabled();
    await expect(page.getByLabel("Password", { exact: true })).toBeDisabled();
    await expect(
      page.locator('form.login-form button[type="submit"]'),
    ).toBeDisabled();
    await expect(page.locator("form.login-form")).toHaveAttribute(
      "method",
      "post",
    );
  } finally {
    await context.close();
  }
});

test("unauthenticated dashboards and APIs reject access", async ({
  page,
  request,
}) => {
  for (const path of ["/admin", "/admin/users", "/authority", "/officer"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
  for (const path of ["/api/users", "/api/auth/session", "/api/areas/assigned"])
    expect((await request.get(path)).status()).toBe(401);
  expect((await request.post("/api/users", { data: {} })).status()).toBe(401);
});
for (const role of ["ADMIN", "AUTHORITY", "GROUND_OFFICER"] as const)
  test(`valid ${role} login reaches correct dashboard and logs out`, async ({
    page,
  }) => {
    await login(page, role);
    await expect(page.getByRole("main")).toBeVisible();
    await page.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto(credentials[role].path);
    await expect(page).toHaveURL(/\/login$/);
  });
test("invalid password and inactive account give generic error", async ({
  page,
}) => {
  await page.goto("/login");
  await page
    .getByLabel("Work email", { exact: true })
    .fill(credentials.ADMIN.email);
  await page.getByLabel("Password", { exact: true }).fill("incorrect-password");
  await page.getByRole("button", { name: "Sign in to workspace" }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: /Unable to sign in|Access denied/ }),
  ).toHaveText("Unable to sign in. Check your credentials or try again later.");
  const password = randomBytes(16).toString("hex");
  const inactive = await db.user.create({
    data: {
      name: "Inactive Test",
      email: "inactive@test.example",
      passwordHash: await hash(password, 12),
      role: "AUTHORITY",
      isActive: false,
    },
  });
  await page.getByLabel("Work email", { exact: true }).fill(inactive.email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in to workspace" }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: /Unable to sign in|Access denied/ }),
  ).toHaveText("Unable to sign in. Check your credentials or try again later.");
});
test("cross-role pages and direct API user creation are denied", async ({
  page,
}) => {
  await login(page, "AUTHORITY");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/authority\?access=denied/);
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: /Unable to sign in|Access denied/ }),
  ).toContainText("Access denied");
  expect(
    (
      await page.request.post("/api/users", { headers: { origin }, data: {} })
    ).status(),
  ).toBe(403);
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await login(page, "GROUND_OFFICER");
  await page.goto("/authority");
  await expect(page).toHaveURL(/\/officer\?access=denied/);
  await page.waitForLoadState("networkidle");
  expect((await page.request.get("/api/users")).status()).toBe(403);
});
test("admin creates, edits, changes role and deactivates a user; audits are atomic", async ({
  page,
}) => {
  await login(page, "ADMIN");
  await page.getByRole("button", { name: "Add user" }).click();
  await page.getByLabel("Full name").fill("New Responder");
  await page.getByLabel("Work email", { exact: true }).fill("new@test.example");
  await page
    .getByLabel("Initial password")
    .fill(randomBytes(16).toString("hex"));
  await page.getByLabel("Operational role").selectOption("GROUND_OFFICER");
  await page.getByRole("button", { name: "Create user", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  await expect(
    page.getByText("new@test.example", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Edit New Responder", exact: true })
    .click();
  await page.getByLabel("Operational role").selectOption("AUTHORITY");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "new@test.example" });
  await expect(row).toContainText("Authority");
  await row.getByRole("button", { name: "Deactivate", exact: true }).click();
  await expect(row).toContainText("Inactive");
  const user = await db.user.findUniqueOrThrow({
    where: { email: "new@test.example" },
  });
  const logs = await db.auditLog.findMany({ where: { entityId: user.id } });
  expect(logs.map((l) => l.action)).toEqual(
    expect.arrayContaining([
      "USER_CREATED",
      "USER_ROLE_CHANGED",
      "USER_DEACTIVATED",
    ]),
  );
  expect(logs.find((l) => l.action === "USER_ROLE_CHANGED")?.metadata).toEqual({
    before: "GROUND_OFFICER",
    after: "AUTHORITY",
  });
  const response = await page.request.get("/api/users");
  const text = await response.text();
  expect(text).not.toContain("passwordHash");
  expect(text).not.toContain("password");
  const detail = await page.request.get(`/api/users/${user.id}`);
  expect(await detail.text()).not.toContain("passwordHash");
});
test("officer only retrieves own assigned areas and cannot access an unassigned area", async ({
  page,
}) => {
  const area = await db.area.create({
    data: { name: "Private sector", district: "Test", state: "Test" },
  });
  await login(page, "GROUND_OFFICER");
  const response = await page.request.get(
    "/api/areas/assigned?officerId=someone-else",
  );
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.data).toHaveLength(1);
  expect(body.data[0].area.name).toBe("Development Sector A");
  expect(body.data[0]).not.toHaveProperty("officer");
  expect((await page.request.get(`/api/areas/${area.id}`)).status()).toBe(403);
  expect(
    (await page.request.get(`/api/areas/${body.data[0].area.id}`)).status(),
  ).toBe(200);
});
test("last active admin is protected and failed changes leave no audit", async ({
  context,
}) => {
  await apiLogin(context, "ADMIN");
  const admin = await db.user.findUniqueOrThrow({
    where: { email: credentials.ADMIN.email },
  });
  const before = await db.auditLog.count({ where: { entityId: admin.id } });
  const response = await context.request.patch(`/api/users/${admin.id}`, {
    headers: { origin },
    data: { isActive: false },
  });
  expect(response.status()).toBe(409);
  expect((await response.json()).error.code).toBe("LAST_ADMIN");
  expect(await db.auditLog.count({ where: { entityId: admin.id } })).toBe(
    before,
  );
});
test("malformed input, missing users, duplicate email, pagination and CSRF are handled", async ({
  context,
}) => {
  await apiLogin(context, "ADMIN");
  expect(
    (await context.request.post("/api/users", { data: {} })).status(),
  ).toBe(403);
  expect(
    (
      await context.request.post("/api/users", {
        headers: { origin },
        data: {},
      })
    ).status(),
  ).toBe(422);
  expect((await context.request.get("/api/users/not-an-id")).status()).toBe(
    422,
  );
  expect(
    (await context.request.get("/api/users/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa")).status(),
  ).toBe(404);
  expect(
    (
      await context.request.post("/api/users", {
        headers: { origin },
        data: {
          name: "Duplicate",
          email: credentials.ADMIN.email,
          role: "ADMIN",
          password: randomBytes(16).toString("hex"),
        },
      })
    ).status(),
  ).toBe(409);
  const page = await (
    await context.request.get("/api/users?page=1&pageSize=1")
  ).json();
  expect(page.data).toHaveLength(1);
  expect(page.meta.pageSize).toBe(1);
});
test("existing sessions respect deactivation and role changes", async ({
  browser,
}) => {
  const officer = await db.user.findUniqueOrThrow({
    where: { email: credentials.GROUND_OFFICER.email },
  });
  const officerContext = await browser.newContext();
  const adminContext = await browser.newContext();
  try {
    await apiLogin(officerContext, "GROUND_OFFICER");
    await apiLogin(adminContext, "ADMIN");
    expect(
      (await officerContext.request.get("/api/areas/assigned")).status(),
    ).toBe(200);
    await adminContext.request.patch(`/api/users/${officer.id}`, {
      headers: { origin },
      data: { role: "AUTHORITY" },
    });
    expect(
      (await officerContext.request.get("/api/areas/assigned")).status(),
    ).toBe(403);
    await adminContext.request.patch(`/api/users/${officer.id}`, {
      headers: { origin },
      data: { isActive: false },
    });
    expect(
      (await officerContext.request.get("/api/auth/session")).status(),
    ).toBe(401);
  } finally {
    await db.user.update({
      where: { id: officer.id },
      data: { role: "GROUND_OFFICER", isActive: true },
    });
    await officerContext.close();
    await adminContext.close();
  }
});
test("login limiter is shared and rejects attempts after threshold", async ({
  context,
}) => {
  const email = "limited@test.example",
    password = randomBytes(16).toString("hex");
  await db.user.create({
    data: {
      name: "Limited User",
      email,
      passwordHash: await hash(password, 12),
      role: "AUTHORITY",
    },
  });
  const csrf = await (await context.request.get("/api/auth/csrf")).json();
  for (let i = 0; i < 10; i++)
    await context.request.post("/api/auth/callback/credentials", {
      form: {
        email,
        password: "incorrect",
        csrfToken: csrf.csrfToken,
        json: "true",
      },
    });
  const result = await (
    await context.request.post("/api/auth/callback/credentials", {
      form: { email, password, csrfToken: csrf.csrfToken, json: "true" },
    })
  ).json();
  expect(result.url).toContain("CredentialsSignin");
});
test("concurrent administrator deactivations preserve an active admin", async ({
  browser,
}) => {
  const password = randomBytes(16).toString("hex");
  const a = await db.user.create({
    data: {
      name: "Concurrent Admin",
      email: "concurrent@test.example",
      passwordHash: await hash(password, 12),
      role: "ADMIN",
    },
  });
  const original = await db.user.findUniqueOrThrow({
    where: { email: credentials.ADMIN.email },
  });
  const c = await browser.newContext();
  try {
    await apiLogin(c, "ADMIN");
    const responses = await Promise.all([
      c.request.patch(`/api/users/${a.id}`, {
        headers: { origin },
        data: { isActive: false },
      }),
      c.request.patch(`/api/users/${original.id}`, {
        headers: { origin },
        data: { isActive: false },
      }),
    ]);
    expect(responses.some((r) => r.status() !== 200)).toBe(true);
    expect(responses.every((r) => [200, 401, 409].includes(r.status()))).toBe(
      true,
    );
    expect(
      await db.user.count({ where: { role: "ADMIN", isActive: true } }),
    ).toBeGreaterThanOrEqual(1);
  } finally {
    await db.user.update({
      where: { id: original.id },
      data: { isActive: true },
    });
    await db.user.update({ where: { id: a.id }, data: { isActive: false } });
    await c.close();
  }
});
test("desktop and mobile layouts fit viewport; dark mode and dialogs work", async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem("floodops-theme", "dark"));
  await page.setViewportSize({ width: 1440, height: 1100 });
  await login(page, "ADMIN");
  await page.screenshot({
    path: "test-results/admin-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  const themeToggle = page.getByRole("button", { name: "Toggle color theme" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  await themeToggle.click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await themeToggle.click();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.screenshot({
    path: "test-results/admin-dark.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Add user" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByLabel("Close dialog").click();
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await expect(
    page.getByRole("button", { name: "Toggle navigation" }),
  ).toHaveAttribute("aria-expanded", "true");
  await expect(
    page.getByRole("button", { name: "Sign out", exact: true }),
  ).toBeInViewport();
  await page.getByRole("button", { name: "Toggle navigation" }).click();
  await page.screenshot({
    path: "test-results/admin-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole("heading", { name: "Official sign-in" }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/login-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
});
