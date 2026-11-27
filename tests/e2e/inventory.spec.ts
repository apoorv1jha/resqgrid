import { randomUUID } from "node:crypto";
import { PrismaClient, type Role } from "@prisma/client";
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type BrowserContext,
} from "@playwright/test";
import { origin } from "./origin";

const db = new PrismaClient();
const api = "/api/inventory";
const account = {
  ADMIN: "ADMIN",
  AUTHORITY: "AUTHORITY",
  GROUND_OFFICER: "OFFICER",
} as const;

async function signIn(context: BrowserContext, role: Role) {
  const { csrfToken } = await (
    await context.request.get("/api/auth/csrf")
  ).json();
  const user = account[role];
  const result = await context.request.post("/api/auth/callback/credentials", {
    form: {
      email: process.env[`SEED_${user}_EMAIL`]!,
      password: process.env[`SEED_${user}_PASSWORD`]!,
      csrfToken,
      callbackUrl: origin,
      json: "true",
    },
  });
  expect(result.status(), await result.text()).toBe(200);
  const session = await (await context.request.get("/api/auth/session")).json();
  expect(session.data.role).toBe(role);
}

async function responseData(response: APIResponse, status = 200) {
  expect(response.status(), await response.text()).toBe(status);
  return (await response.json()).data;
}

function mutation(
  request: APIRequestContext,
  path: string,
  data: object,
  key = randomUUID(),
) {
  return request.post(`${api}${path}`, {
    data,
    headers: { origin, "Idempotency-Key": key },
  });
}

async function fixtures(
  request: APIRequestContext,
  config: { expiry?: boolean; areaId?: string; unit?: "PIECE" | "LITER" } = {},
) {
  const code = randomUUID().slice(0, 8);
  const category = await responseData(
    await mutation(request, "/categories", { name: `Rescue supplies ${code}` }),
    201,
  );
  const resource = await responseData(
    await mutation(request, "/resources", {
      name: `Rescue Boat ${code}`,
      sku: `BOAT-${code}`,
      categoryId: category.id,
      unit: config.unit ?? "PIECE",
      requiresExpiryTracking: config.expiry ?? false,
    }),
    201,
  );
  const location = await responseData(
    await mutation(request, "/locations", {
      name: `Warehouse ${code}`,
      code: `DEPOT-${code}`,
      address: "Central road",
      district: "Ludhiana",
      state: "Punjab",
      areaId: config.areaId ?? null,
    }),
    201,
  );
  return {
    category,
    resource,
    location,
    target: { resourceId: resource.id, locationId: location.id },
  };
}

async function stockAt(
  request: APIRequestContext,
  { resourceId, locationId }: { resourceId: string; locationId: string },
) {
  return responseData(
    await request.get(
      `${api}/stock?resourceId=${resourceId}&locationId=${locationId}`,
    ),
  );
}

const roleCookies = new Map<
  Role,
  Awaited<ReturnType<BrowserContext["cookies"]>>
>();

test.beforeAll(async ({ browser }) => {
  // Reuse one real session per account so the combined suite stays within the login limit.
  for (const role of Object.keys(account) as Role[]) {
    const context = await browser.newContext();
    try {
      await signIn(context, role);
      roleCookies.set(role, await context.cookies());
    } finally {
      await context.close();
    }
  }
});

async function login(context: BrowserContext, role: Role) {
  await context.addCookies(roleCookies.get(role)!);
}

test.afterAll(async () => db.$disconnect());

test("inventory routes authenticate, enforce role permissions, and validate input", async ({
  request,
  browser,
}) => {
  for (const path of [
    "/categories",
    "/resources",
    "/locations",
    "/stock",
    "/transactions",
    "/summary",
  ]) {
    expect((await request.get(`${api}${path}`)).status()).toBe(401);
  }
  expect((await mutation(request, "/stock/in", {})).status()).toBe(401);
  const authority = await browser.newContext();
  const officer = await browser.newContext();
  const admin = await browser.newContext();
  try {
    await Promise.all([
      login(authority, "AUTHORITY"),
      login(officer, "GROUND_OFFICER"),
      login(admin, "ADMIN"),
    ]);
    expect((await mutation(authority.request, "/resources", {})).status()).toBe(
      403,
    );
    expect((await mutation(officer.request, "/stock/in", {})).status()).toBe(
      403,
    );
    expect(
      (await mutation(authority.request, "/stock/adjust", {})).status(),
    ).toBe(403);
    expect(
      (await mutation(authority.request, "/stock/maintenance", {})).status(),
    ).toBe(403);
    expect((await authority.request.get(`${api}/transactions`)).status()).toBe(
      403,
    );
    expect(
      (await admin.request.post(`${api}/categories`, { data: {} })).status(),
    ).toBe(403);
    expect(
      (
        await mutation(admin.request, "/locations", { areaId: "bad-id" })
      ).status(),
    ).toBe(422);
    expect(
      (await admin.request.get(`${api}/stock?pageSize=101`)).status(),
    ).toBe(422);
    expect(
      (
        await admin.request.get(`${api}/resources/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa`)
      ).status(),
    ).toBe(404);
  } finally {
    await Promise.all([authority.close(), officer.close(), admin.close()]);
  }
});

test("receipts, maintenance and restoration commit matching balances, ledger records and audits", async ({
  context,
}) => {
  await login(context, "ADMIN");
  const request = context.request;
  const { target, location, resource, category } = await fixtures(request);
  expect(resource.sku).toBe(resource.sku.toUpperCase());
  const updated = await responseData(
    await request.patch(`${api}/categories/${category.id}`, {
      headers: { origin },
      data: { description: "Water rescue equipment" },
    }),
  );
  expect(updated.isActive).toBe(true);
  expect(
    (
      await request.get(
        `${api}/resources?categoryId=${category.id}&search=boat&pageSize=1`,
      )
    ).status(),
  ).toBe(200);

  const received = await responseData(
    await mutation(request, "/stock/in", { ...target, quantity: 10 }),
    201,
  );
  expect(received.beforeState.availableQty).toBe(0);
  expect(received.afterState.availableQty).toBe(10);
  expect((await stockAt(request, target))[0].usableQty).toBe(10);

  const maintenance = await responseData(
    await mutation(request, "/stock/maintenance", {
      ...target,
      quantity: 2,
      reason: "Scheduled hull inspection",
      transactionType: "MARK_MAINTENANCE",
    }),
    201,
  );
  expect(maintenance.afterState).toMatchObject({
    availableQty: 8,
    maintenanceQty: 2,
  });
  expect((await stockAt(request, target))[0]).toMatchObject({
    usableQty: 8,
    maintenanceQty: 2,
  });

  const restore = await responseData(
    await mutation(request, "/stock/maintenance", {
      ...target,
      quantity: 1,
      reason: "Hull repair completed",
      transactionType: "RESTORE_FROM_MAINTENANCE",
    }),
    201,
  );
  expect(restore.beforeState).toMatchObject({
    availableQty: 8,
    maintenanceQty: 2,
  });
  expect(restore.afterState).toMatchObject({
    availableQty: 9,
    maintenanceQty: 1,
  });
  expect((await stockAt(request, target))[0]).toMatchObject({
    usableQty: 9,
    maintenanceQty: 1,
  });

  const adjust = {
    ...target,
    reason: "Physical count correction",
    transactionType: "STOCK_ADJUSTMENT_OUT",
  };
  expect(
    (
      await mutation(request, "/stock/adjust", { ...adjust, quantity: 10 })
    ).status(),
  ).toBe(409);
  expect(
    (
      await mutation(request, "/stock/adjust", { ...adjust, quantity: -1 })
    ).status(),
  ).toBe(422);
  expect(
    (
      await mutation(request, "/stock/adjust", { ...adjust, quantity: "0.5" })
    ).status(),
  ).toBe(422);
  expect(
    (
      await mutation(request, "/stock/adjust", {
        ...adjust,
        quantity: 1,
        reason: "No",
      })
    ).status(),
  ).toBe(422);
  expect(
    (
      await request.patch(`${api}/locations/${location.id}`, {
        headers: { origin },
        data: { isActive: false },
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await request.patch(`${api}/resources/${resource.id}`, {
        headers: { origin },
        data: { unit: "KG" },
      })
    ).status(),
  ).toBe(409);
  expect(
    (await request.delete(`${api}/resources/${resource.id}`)).status(),
  ).toBe(405);

  const ledger = await responseData(
    await request.get(`${api}/transactions?resourceId=${resource.id}`),
  );
  expect(ledger.map(({ id }: { id: string }) => id)).toEqual([
    restore.id,
    maintenance.id,
    received.id,
  ]);
  expect(
    await db.auditLog.count({
      where: {
        entityType: "InventoryTransaction",
        entityId: { in: [received.id, maintenance.id, restore.id] },
      },
    }),
  ).toBe(3);
  const detailPath = `${api}/transactions/${restore.id}`;
  expect(
    (
      await request.patch(detailPath, {
        headers: { origin },
        data: { quantity: 99 },
      })
    ).status(),
  ).toBe(405);
  expect(
    (await request.delete(detailPath, { headers: { origin } })).status(),
  ).toBe(405);
  expect(await responseData(await request.get(detailPath))).toMatchObject({
    quantity: 1,
    reason: restore.reason,
  });
  const summary = await responseData(await request.get(`${api}/summary`));
  expect(summary.byLocation).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: location.id,
        unit: "PIECE",
        usableQty: 9,
        maintenanceQty: 1,
      }),
    ]),
  );
});

test("idempotent and conflicting concurrent mutations preserve a continuous non-negative ledger", async ({
  context,
}) => {
  await login(context, "ADMIN");
  const request = context.request;
  const { target } = await fixtures(request);
  const key = randomUUID();
  const receipt = { ...target, quantity: 10 };
  const duplicates = await Promise.all([
    mutation(request, "/stock/in", receipt, key),
    mutation(request, "/stock/in", receipt, key),
  ]);
  expect(duplicates.map((r) => r.status()).sort()).toEqual([200, 201]);
  expect((await duplicates[0].json()).data.id).toBe(
    (await duplicates[1].json()).data.id,
  );
  expect(
    (
      await mutation(request, "/stock/in", { ...receipt, quantity: 11 }, key)
    ).status(),
  ).toBe(409);
  expect((await stockAt(request, target))[0].usableQty).toBe(10);

  const plusOne = {
    ...target,
    quantity: 1,
    reason: "Confirmed count correction",
    transactionType: "STOCK_ADJUSTMENT_IN",
  };
  const additions = await Promise.all(
    Array.from({ length: 4 }, () =>
      mutation(request, "/stock/adjust", plusOne),
    ),
  );
  for (const addition of additions)
    expect(addition.status(), await addition.text()).toBe(201);
  const withdrawal = {
    ...plusOne,
    quantity: 9,
    transactionType: "STOCK_ADJUSTMENT_OUT",
  };
  const withdrawals = await Promise.all([
    mutation(request, "/stock/adjust", withdrawal),
    mutation(request, "/stock/adjust", withdrawal),
  ]);
  expect(withdrawals.map((r) => r.status()).sort()).toEqual([201, 409]);
  expect((await stockAt(request, target))[0].usableQty).toBe(5);
  const ledger = await responseData(
    await request.get(`${api}/transactions?resourceId=${target.resourceId}`),
  );
  expect(ledger).toHaveLength(6);
  expect(
    ledger.map(
      (t: { afterState: { availableQty: number } }) =>
        t.afterState.availableQty,
    ),
  ).toEqual([5, 14, 13, 12, 11, 10]);
  expect(
    await db.auditLog.count({
      where: {
        entityType: "InventoryTransaction",
        entityId: { in: ledger.map((t: { id: string }) => t.id) },
      },
    }),
  ).toBe(6);
});

test("expiry and damage reduce usable stock while fractional units reconcile exactly", async ({
  context,
}) => {
  await login(context, "ADMIN");
  const request = context.request;
  const { target, resource, location } = await fixtures(request, {
    expiry: true,
    unit: "LITER",
  });
  expect(
    (
      await mutation(request, "/stock/in", { ...target, quantity: "0.125" })
    ).status(),
  ).toBe(422);
  const expiryDate = new Date(Date.now() + 86_400_000)
    .toISOString()
    .slice(0, 10);
  const receipt = await responseData(
    await mutation(request, "/stock/in", {
      ...target,
      quantity: "10.125",
      batchNumber: "LOT-A",
      expiryDate,
    }),
    201,
  );
  expect(receipt.quantity).toBe(10125);
  expect((await stockAt(request, target))[0]).toMatchObject({
    usableQty: 10125,
    expired: false,
    unit: "LITER",
  });
  await responseData(
    await mutation(request, "/stock/maintenance", {
      ...target,
      batchId: receipt.batchId,
      quantity: "0.125",
      reason: "Damaged during inspection",
      transactionType: "MARK_UNUSABLE",
      disposition: "DAMAGED",
      source: "AVAILABLE",
    }),
    201,
  );
  expect((await stockAt(request, target))[0]).toMatchObject({
    usableQty: 10000,
    unusableQty: 125,
  });
  // Simulate the passage of time for the stored expiry date on the disposable database.
  await db.inventoryBatch.update({
    where: { id: receipt.batchId },
    data: { expiryDate: new Date("2000-01-01") },
  });
  expect((await stockAt(request, target))[0]).toMatchObject({
    usableQty: 0,
    unusableQty: 10125,
    expired: true,
  });
  const low = await responseData(
    await request.get(`${api}/stock?resourceId=${resource.id}&low=true`),
  );
  expect(low).toHaveLength(1);
  expect(
    (
      await mutation(request, "/stock/in", {
        ...target,
        batchId: receipt.batchId,
        quantity: "0.125",
      })
    ).status(),
  ).toBe(409);
  expect(
    (
      await mutation(request, "/stock/maintenance", {
        ...target,
        batchId: receipt.batchId,
        quantity: "1",
        reason: "Expired stock inspection",
        transactionType: "RESTORE_FROM_MAINTENANCE",
      })
    ).status(),
  ).toBe(409);
  const summary = await responseData(await request.get(`${api}/summary`));
  expect(summary.byLocation).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: location.id,
        unit: "LITER",
        usableQty: 0,
        unusableQty: 10125,
      }),
    ]),
  );
  await responseData(
    await mutation(request, "/stock/maintenance", {
      ...target,
      batchId: receipt.batchId,
      quantity: 10,
      reason: "Expired stock disposal",
      transactionType: "MARK_UNUSABLE",
      disposition: "EXPIRED",
      source: "AVAILABLE",
    }),
    201,
  );
  expect((await stockAt(request, target))[0]).toMatchObject({
    usableQty: 0,
    unusableQty: 10125,
    recordedAvailableQty: 0,
  });
  await responseData(
    await request.patch(`${api}/locations/${location.id}`, {
      headers: { origin },
      data: { isActive: false },
    }),
  );
});

test("stock bounds apply per balance and dashboard totals span multiple batches", async ({
  context,
}) => {
  await login(context, "ADMIN");
  const request = context.request;
  const { target, location } = await fixtures(request);
  for (const batchNumber of ["LARGE-A", "LARGE-B"]) {
    await responseData(
      await mutation(request, "/stock/in", {
        ...target,
        batchNumber,
        quantity: 2_000_000_000,
      }),
      201,
    );
  }
  expect(
    (
      await mutation(request, "/stock/in", {
        ...target,
        batchNumber: "LARGE-A",
        quantity: 200_000_000,
      })
    ).status(),
  ).toBe(422);
  const balances = await stockAt(request, target);
  expect(balances).toHaveLength(2);
  expect(
    balances.every(
      (row: { usableQty: number }) => row.usableQty === 2_000_000_000,
    ),
  ).toBe(true);
  expect(
    await responseData(
      await request.get(
        `${api}/stock?resourceId=${target.resourceId}&low=true`,
      ),
    ),
  ).toEqual([]);
  const summary = await responseData(await request.get(`${api}/summary`));
  expect(summary.byLocation).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: location.id,
        unit: "PIECE",
        usableQty: 4_000_000_000,
      }),
    ]),
  );
});

test("ground officer inventory and summary only expose active locations in assigned areas", async ({
  context,
  browser,
}) => {
  await login(context, "ADMIN");
  const officer = await browser.newContext();
  const authority = await browser.newContext();
  try {
    await Promise.all([
      login(officer, "GROUND_OFFICER"),
      login(authority, "AUTHORITY"),
    ]);
    const assigned = await db.area.findFirstOrThrow({
      where: { name: "Development Sector A" },
    });
    const unrelated = await db.area.create({
      data: { name: "Inventory-only area", district: "Test", state: "Punjab" },
    });
    const visible = await fixtures(context.request, { areaId: assigned.id });
    const hidden = await fixtures(context.request, { areaId: unrelated.id });
    const unassigned = await fixtures(context.request);
    for (const { target } of [visible, hidden, unassigned]) {
      await responseData(
        await mutation(context.request, "/stock/in", {
          ...target,
          quantity: 10,
        }),
        201,
      );
    }
    expect(await stockAt(officer.request, visible.target)).toHaveLength(1);
    const filtered = await responseData(
      await officer.request.get(
        `${api}/stock?categoryId=${visible.category.id}&search=boat`,
      ),
    );
    expect(filtered).toHaveLength(1);
    expect(
      await responseData(
        await officer.request.get(
          `${api}/stock?categoryId=${hidden.category.id}&search=boat&low=true`,
        ),
      ),
    ).toEqual([]);
    for (const { target, location, resource } of [hidden, unassigned]) {
      expect(await stockAt(officer.request, target)).toEqual([]);
      expect(
        (await officer.request.get(`${api}/locations/${location.id}`)).status(),
      ).toBe(404);
      expect(
        (await officer.request.get(`${api}/resources/${resource.id}`)).status(),
      ).toBe(404);
      expect(await stockAt(authority.request, target)).toHaveLength(1);
    }
    const summary = await responseData(
      await officer.request.get(`${api}/summary`),
    );
    expect(summary.byLocation.map((row: { id: string }) => row.id)).toEqual([
      visible.location.id,
    ]);
    expect(summary.byCategory.map((row: { id: string }) => row.id)).toEqual([
      visible.category.id,
    ]);
    expect(summary.recentTransactions).toEqual([]);
    const page = await officer.newPage();
    await page.goto("/officer/inventory");
    await expect(page.getByText(visible.resource.name)).toBeVisible();
    await expect(page.getByText(hidden.resource.name)).toHaveCount(0);
    await page.goto("/admin/inventory");
    await expect(page).toHaveURL(/\/officer\?access=denied/);
    const authorityPage = await authority.newPage();
    await authorityPage.goto("/authority");
    await authorityPage
      .getByRole("link", { name: "Inventory", exact: true })
      .click();
    await expect(
      authorityPage.getByText(unassigned.resource.name),
    ).toBeVisible();
    await expect(
      authorityPage.getByRole("button", { name: "Add stock" }),
    ).toHaveCount(0);
  } finally {
    await Promise.all([officer.close(), authority.close()]);
  }
});

test("admin inventory forms post confirmed stock and render the ledger on mobile", async ({
  page,
  context,
}) => {
  await login(context, "ADMIN");
  const { category, location } = await fixtures(context.request);
  await page.goto("/admin/inventory/resources/new");
  await page.getByLabel("Resource name").fill("UI rescue basket");
  await page.getByLabel("SKU", { exact: true }).fill("ui-basket");
  await page.getByLabel("Category", { exact: true }).selectOption(category.id);
  await page.getByRole("button", { name: "Register resource" }).click();
  await expect(
    page.getByRole("heading", { name: "UI rescue basket" }),
  ).toBeVisible();
  await expect(
    page.getByText("Resource registered.", { exact: true }),
  ).toBeVisible();
  const resource = await db.resource.findUniqueOrThrow({
    where: { sku: "UI-BASKET" },
  });

  await page.goto(`/admin/inventory/stock?resourceId=${resource.id}`);
  await page.getByRole("button", { name: "Add stock", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Resource", { exact: true })
    .selectOption(resource.id);
  await dialog
    .getByLabel("Location", { exact: true })
    .selectOption(location.id);
  await dialog.getByLabel("Quantity", { exact: true }).fill("10");
  await dialog.getByRole("button", { name: "Review movement" }).click();
  await expect(
    dialog.getByText(/Confirm this movement of 10 pieces/),
  ).toBeVisible();
  await dialog.getByRole("button", { name: "Confirm and post" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByText("Stock movement recorded.", { exact: true }),
  ).toBeVisible();
  const row = page.getByRole("row").filter({ hasText: "UI rescue basket" });
  await expect(row).toContainText("10 pieces");

  await row
    .getByRole("button", { name: /Maintenance and unusable stock/ })
    .click();
  await dialog.getByLabel("Quantity", { exact: true }).fill("2");
  await dialog
    .getByLabel("Reason", { exact: true })
    .fill("Inspect the safety belt");
  await dialog.getByRole("button", { name: "Review movement" }).click();
  await dialog.getByRole("button", { name: "Confirm and post" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(row).toContainText("8 pieces");
  await expect(row).toContainText("2 pieces");

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/admin/inventory");
  await expect(
    page.getByRole("heading", { name: "Inventory overview" }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .getByRole("link", { name: "Sent to maintenance", exact: true })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Recorded balance change" }),
  ).toBeVisible();
  await expect(
    page.getByText("Inspect the safety belt", { exact: true }),
  ).toBeVisible();
});
