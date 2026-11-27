import { randomUUID } from "node:crypto";
import { hash } from "bcryptjs";
import { PrismaClient, type Role } from "@prisma/client";
import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type BrowserContext,
} from "@playwright/test";
import { origin } from "./origin";

const db = new PrismaClient();
const headers = { origin };
const accounts = new Map<Role, string>();
const sessions = new Map<
  Role,
  Awaited<ReturnType<BrowserContext["cookies"]>>
>();
let assignedAreaId: string;
let unrelatedAreaId: string;

test.beforeAll(async ({ browser }) => {
  for (const role of ["ADMIN", "AUTHORITY", "GROUND_OFFICER"] as const) {
    const email = `phase3-${randomUUID()}@test.example`;
    const password = randomUUID();
    const user = await db.user.create({
      data: {
        email,
        name: `Phase 3 ${role}`,
        role,
        passwordHash: await hash(password, 12),
      },
    });
    accounts.set(role, user.id);
    const context = await browser.newContext();
    try {
      const { csrfToken } = await (
        await context.request.get("/api/auth/csrf")
      ).json();
      await context.request.post("/api/auth/callback/credentials", {
        form: {
          email,
          password,
          csrfToken,
          callbackUrl: origin,
          json: "true",
        },
      });
      expect((await context.request.get("/api/auth/session")).status()).toBe(
        200,
      );
      sessions.set(role, await context.cookies());
    } finally {
      await context.close();
    }
  }
  const suffix = randomUUID().slice(0, 8);
  const [assigned, unrelated] = await Promise.all(
    ["Assigned", "Unrelated"].map((name) =>
      db.area.create({
        data: {
          name: `${name} ${suffix}`,
          district: "Ludhiana",
          state: "Punjab",
        },
      }),
    ),
  );
  assignedAreaId = assigned.id;
  unrelatedAreaId = unrelated.id;
  await db.fieldAssignment.create({
    data: {
      officerId: accounts.get("GROUND_OFFICER")!,
      assignedById: accounts.get("ADMIN")!,
      areaId: assignedAreaId,
    },
  });
});

test.afterAll(async () => {
  await db.user.updateMany({
    where: { id: { in: [...accounts.values()] } },
    data: { isActive: false },
  });
  await db.$disconnect();
});

async function asRole(browser: Browser, role: Role) {
  const context = await browser.newContext();
  await context.addCookies(sessions.get(role)!);
  return context;
}

async function success(response: APIResponse, status = 200) {
  expect(response.status(), await response.text()).toBe(status);
  return (await response.json()).data;
}

const post = (
  client: APIRequestContext,
  path: string,
  data: object,
  key = randomUUID(),
) =>
  client.post(path, { headers: { ...headers, "Idempotency-Key": key }, data });
const patch = (
  client: APIRequestContext,
  path: string,
  data: object,
  key = randomUUID(),
) =>
  client.patch(path, { headers: { ...headers, "Idempotency-Key": key }, data });

async function setup(
  admin: APIRequestContext,
  authority: APIRequestContext,
  areaId = assignedAreaId,
  expiry = false,
) {
  const suffix = randomUUID().slice(0, 8);
  const team = await success(
    await post(admin, "/api/rescue-teams", {
      name: `River Rescue ${suffix}`,
      code: `TEAM-${suffix}`,
      organizationType: "NDRF",
      contactPhone: "+91 0000000000",
    }),
    201,
  );
  const operation = await success(
    await post(authority, "/api/operations", {
      title: `Flood rescue ${suffix}`,
      areaId,
      priority: "HIGH",
      description: "Operational plan for the affected area.",
    }),
    201,
  );
  const category = await success(
    await post(admin, "/api/inventory/categories", {
      name: `Rescue equipment ${suffix}`,
    }),
    201,
  );
  const resource = await success(
    await post(admin, "/api/inventory/resources", {
      name: `Rescue Boat ${suffix}`,
      sku: `BOAT-${suffix}`,
      categoryId: category.id,
      unit: "PIECE",
      requiresExpiryTracking: expiry,
    }),
    201,
  );
  const location = await success(
    await post(admin, "/api/inventory/locations", {
      name: `Warehouse ${suffix}`,
      code: `DEPOT-${suffix}`,
      address: "Central road",
      district: "Ludhiana",
      state: "Punjab",
    }),
    201,
  );
  const stockTarget = { resourceId: resource.id, locationId: location.id };
  const expiryDate = new Date(Date.now() + 86_400_000)
    .toISOString()
    .slice(0, 10);
  const receipt = await success(
    await post(admin, "/api/inventory/stock/in", {
      ...stockTarget,
      quantity: 10,
      ...(expiry ? { batchNumber: "LOT-A", expiryDate } : {}),
    }),
    201,
  );
  const request = await success(
    await post(authority, `/api/operations/${operation.id}/requests`, {
      resourceId: resource.id,
      requestedQty: 10,
      notes: "Evacuation transport",
    }),
    201,
  );
  const item = {
    resourceId: resource.id,
    inventoryLocationId: location.id,
    inventoryBatchId: receipt.batchId,
    resourceRequestId: request.id,
  };
  const target = { operationId: operation.id, rescueTeamId: team.id };
  return {
    team,
    operation,
    resource,
    location,
    request,
    stockTarget,
    receipt,
    item,
    target,
  };
}

async function contexts(browser: Browser) {
  const [admin, authority, officer] = await Promise.all(
    (["ADMIN", "AUTHORITY", "GROUND_OFFICER"] as const).map((role) =>
      asRole(browser, role),
    ),
  );
  return {
    admin,
    authority,
    officer,
    close: () =>
      Promise.all([admin.close(), authority.close(), officer.close()]),
  };
}

test("roles control writes and officers only read assigned operations, teams and allocations", async ({
  browser,
  request,
}) => {
  const { admin, authority, officer, close } = await contexts(browser);
  try {
    expect((await request.get("/api/allocations")).status()).toBe(401);
    expect(
      (await post(authority.request, "/api/rescue-teams", {})).status(),
    ).toBe(403);
    expect((await post(officer.request, "/api/operations", {})).status()).toBe(
      403,
    );
    expect((await post(admin.request, "/api/operations", {})).status()).toBe(
      403,
    );
    expect((await post(admin.request, "/api/allocations", {})).status()).toBe(
      403,
    );
    const visible = await setup(admin.request, authority.request);
    const hidden = await setup(
      admin.request,
      authority.request,
      unrelatedAreaId,
    );
    const [visibleAllocation, hiddenAllocation] = await Promise.all(
      [visible, hidden].map(async (fixture) => {
        return success(
          await post(authority.request, "/api/allocations", {
            ...fixture.target,
            items: [{ ...fixture.item, quantity: 5 }],
            coordinationNotes: "Meet at the designated staging point.",
          }),
          201,
        );
      }),
    );
    expect(
      (
        await officer.request.get(`/api/operations/${hidden.operation.id}`)
      ).status(),
    ).toBe(404);
    expect(
      (
        await officer.request.get(
          `/api/operations/${hidden.operation.id}/requests`,
        )
      ).status(),
    ).toBe(404);
    expect(
      (
        await officer.request.get(`/api/rescue-teams/${hidden.team.id}`)
      ).status(),
    ).toBe(404);
    expect(
      (
        await officer.request.get(`/api/allocations/${hiddenAllocation.id}`)
      ).status(),
    ).toBe(404);
    const known = await success(
      await officer.request.get(`/api/allocations/${visibleAllocation.id}`),
    );
    expect(known.items[0].reservedQty).toBe(5);
    expect(known.coordinationNotes).toContain("staging point");
    expect(known.rescueTeam).not.toHaveProperty("contactPhone");
    expect(
      await success(
        await officer.request.get(`/api/allocations?areaId=${unrelatedAreaId}`),
      ),
    ).toEqual([]);
    expect(
      await success(
        await officer.request.get(`/api/operations?areaId=${unrelatedAreaId}`),
      ),
    ).toEqual([]);
    expect(
      (
        await post(officer.request, `/api/allocations/${known.id}/cancel`, {
          reason: "Cancelled by officer",
        })
      ).status(),
    ).toBe(403);
    const page = await officer.newPage();
    await page.goto("/officer/allocations");
    await expect(
      page.getByText(visibleAllocation.allocationCode),
    ).toBeVisible();
    await expect(page.getByText(hiddenAllocation.allocationCode)).toHaveCount(
      0,
    );
    await page.goto("/officer/operations");
    await expect(page.getByText(visible.operation.title)).toBeVisible();
    await expect(page.getByText(hidden.operation.title)).toHaveCount(0);
  } finally {
    await close();
  }
});

test("reservation, modification, partial release and cancellation reconcile stock and request history", async ({
  browser,
}) => {
  const { admin, authority, close } = await contexts(browser);
  try {
    const fixture = await setup(admin.request, authority.request);
    const body = {
      ...fixture.target,
      items: [{ ...fixture.item, quantity: 5 }],
    };
    const key = randomUUID();
    const allocation = await success(
      await post(authority.request, "/api/allocations", body, key),
      201,
    );
    expect(
      (
        await success(
          await post(authority.request, "/api/allocations", body, key),
        )
      ).id,
    ).toBe(allocation.id);
    expect(
      (
        await post(
          authority.request,
          "/api/allocations",
          { ...body, coordinationNotes: "Different request" },
          key,
        )
      ).status(),
    ).toBe(409);
    const path = `/api/allocations/${allocation.id}`;
    const detail = await success(await authority.request.get(path));
    const itemId = detail.items[0].id;
    const stock = () =>
      db.inventoryStock.findFirstOrThrow({
        where: { resourceId: fixture.resource.id },
      });
    const request = () =>
      db.resourceRequest.findUniqueOrThrow({
        where: { id: fixture.request.id },
      });
    expect(await stock()).toMatchObject({
      availableQty: 5,
      reservedQty: 5,
      deliveredQty: 0,
      inUseQty: 0,
    });
    expect(await request()).toMatchObject({
      fulfilledQty: 5,
      status: "PARTIALLY_ALLOCATED",
    });
    expect(
      (
        await patch(
          authority.request,
          `/api/operations/${fixture.operation.id}`,
          { status: "COMPLETED" },
        )
      ).status(),
    ).toBe(409);
    expect(
      (
        await patch(
          authority.request,
          `/api/resource-requests/${fixture.request.id}`,
          { status: "CANCELLED" },
        )
      ).status(),
    ).toBe(409);
    await success(
      await patch(authority.request, path, {
        items: [{ itemId, quantity: 10 }],
        reason: "Verified remaining plan",
        coordinationNotes: "Coordinate at central warehouse.",
      }),
    );
    expect(await request()).toMatchObject({
      fulfilledQty: 10,
      status: "ALLOCATED",
    });
    expect(await stock()).toMatchObject({ availableQty: 0, reservedQty: 10 });
    await success(
      await patch(authority.request, path, {
        items: [{ itemId, quantity: 9 }],
        reason: "Reduced the estimated need",
      }),
    );
    expect(await stock()).toMatchObject({ availableQty: 1, reservedQty: 9 });
    const summary = await success(
      await authority.request.get(
        `/api/allocations/summary?operationId=${fixture.operation.id}`,
      ),
    );
    expect(summary).toMatchObject({
      totalOperations: 1,
      activeAllocations: 1,
      pendingRequests: 1,
      reservedByUnit: [{ unit: "PIECE", quantity: 9 }],
    });

    const released = await success(
      await post(authority.request, `${path}/release`, {
        items: [{ itemId, quantity: 2 }],
        reason: "Two boats are no longer needed.",
      }),
    );
    expect(released.status).toBe("PARTIALLY_RELEASED");
    expect(await stock()).toMatchObject({ availableQty: 3, reservedQty: 7 });
    expect(await request()).toMatchObject({
      fulfilledQty: 7,
      status: "PARTIALLY_ALLOCATED",
    });
    expect(
      (
        await post(authority.request, `${path}/release`, {
          items: [{ itemId, quantity: 8 }],
          reason: "Too many items for release",
        })
      ).status(),
    ).toBe(409);
    const cancel = { reason: "Operation plan was withdrawn." };
    const cancelKey = randomUUID();
    expect(
      (
        await success(
          await post(authority.request, `${path}/cancel`, cancel, cancelKey),
        )
      ).status,
    ).toBe("CANCELLED");
    await success(
      await post(authority.request, `${path}/cancel`, cancel, cancelKey),
    );
    expect(await stock()).toMatchObject({
      availableQty: 10,
      reservedQty: 0,
      deliveredQty: 0,
    });
    expect(await request()).toMatchObject({
      fulfilledQty: 0,
      status: "PENDING",
    });

    const ledger = await db.inventoryTransaction.findMany({
      where: { referenceType: "ALLOCATION", referenceId: allocation.id },
    });
    expect(
      ledger.filter((row) => row.transactionType === "RESERVE"),
    ).toHaveLength(2);
    expect(
      ledger.filter((row) => row.transactionType === "RELEASE"),
    ).toHaveLength(3);
    expect(ledger).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          transactionType: "RESERVE",
          sourceState: "AVAILABLE",
          destinationState: "RESERVED",
          quantity: 5,
          beforeState: expect.objectContaining({ availableQty: 10 }),
          afterState: expect.objectContaining({ reservedQty: 5 }),
        }),
      ]),
    );
    expect(
      await db.auditLog.count({
        where: { entityId: allocation.id, action: "ALLOCATION_CANCELLED" },
      }),
    ).toBe(1);
    const events = await success(
      await admin.request.get(`${path}/events?pageSize=20`),
    );
    expect(
      events.map((event: { eventType: string }) => event.eventType),
    ).toContain("ALLOCATION_CANCELLED");
    await success(
      await patch(
        authority.request,
        `/api/operations/${fixture.operation.id}`,
        { status: "COMPLETED" },
      ),
    );
    expect(
      await db.rescueTeam.findUniqueOrThrow({ where: { id: fixture.team.id } }),
    ).toMatchObject({ operationalStatus: "AVAILABLE" });
  } finally {
    await close();
  }
});

test("competing reservations cannot exceed stock and failed multi-item reservations roll back", async ({
  browser,
}) => {
  const { admin, authority, close } = await contexts(browser);
  try {
    const fixture = await setup(admin.request, authority.request);
    const second = { ...fixture.item, resourceRequestId: null };
    const attempts = await Promise.all(
      [7, 6].map((quantity) =>
        post(authority.request, "/api/allocations", {
          ...fixture.target,
          items: [{ ...second, quantity }],
        }),
      ),
    );
    expect(attempts.map((response) => response.status()).sort()).toEqual([
      201, 409,
    ]);
    const balance = await db.inventoryStock.findFirstOrThrow({
      where: { resourceId: fixture.resource.id },
    });
    expect([6, 7]).toContain(balance.reservedQty);
    expect(balance.availableQty + balance.reservedQty).toBe(10);
    const rollback = await setup(admin.request, authority.request);
    expect(
      (
        await post(authority.request, "/api/allocations", {
          ...rollback.target,
          items: [
            { ...rollback.item, quantity: 1 },
            { ...rollback.item, resourceRequestId: null, quantity: 11 },
          ],
        })
      ).status(),
    ).toBe(409);
    expect(
      await db.allocation.count({
        where: { operationId: rollback.operation.id },
      }),
    ).toBe(0);
    expect(
      await db.inventoryTransaction.count({
        where: { resourceId: rollback.resource.id, transactionType: "RESERVE" },
      }),
    ).toBe(0);
    expect(
      await db.rescueTeam.findUniqueOrThrow({
        where: { id: rollback.team.id },
      }),
    ).toMatchObject({ operationalStatus: "AVAILABLE" });
    expect(
      await db.resourceRequest.findUniqueOrThrow({
        where: { id: rollback.request.id },
      }),
    ).toMatchObject({ fulfilledQty: 0 });
    expect(
      await db.inventoryStock.findFirstOrThrow({
        where: { resourceId: rollback.resource.id },
      }),
    ).toMatchObject({ availableQty: 10, reservedQty: 0 });
  } finally {
    await close();
  }
});

test("stock bounds reject over-reservation, expired stock and maintenance stock", async ({
  browser,
}) => {
  const { admin, authority, close } = await contexts(browser);
  try {
    const fixture = await setup(admin.request, authority.request);
    const postQuantity = (quantity: number) =>
      post(authority.request, "/api/allocations", {
        ...fixture.target,
        items: [{ ...fixture.item, resourceRequestId: null, quantity }],
      });
    expect((await postQuantity(11)).status()).toBe(409);
    await success(
      await post(admin.request, "/api/inventory/stock/maintenance", {
        ...fixture.stockTarget,
        quantity: 5,
        reason: "Repair damaged boat parts",
        transactionType: "MARK_MAINTENANCE",
      }),
      201,
    );
    expect((await postQuantity(6)).status()).toBe(409);

    const expired = await setup(
      admin.request,
      authority.request,
      assignedAreaId,
      true,
    );
    await db.inventoryBatch.update({
      where: { id: expired.receipt.batchId },
      data: { expiryDate: new Date("2000-01-01") },
    });
    expect(
      (
        await post(authority.request, "/api/allocations", {
          ...expired.target,
          items: [{ ...expired.item, quantity: 1 }],
        })
      ).status(),
    ).toBe(409);
  } finally {
    await close();
  }
});

test("allocation wizard reviews and reserves multiple items through the UI", async ({
  browser,
}) => {
  const { admin, authority, close } = await contexts(browser);
  try {
    const fixture = await setup(admin.request, authority.request);
    const page = await authority.newPage();
    await page.goto(
      `/authority/allocations/new?operationId=${fixture.operation.id}`,
    );
    await page
      .getByLabel("Rescue team", { exact: true })
      .selectOption(fixture.team.id);
    await page
      .getByLabel("Resource request 1", { exact: true })
      .selectOption(fixture.request.id);
    await page
      .getByLabel("Location 1", { exact: true })
      .selectOption(fixture.location.id);
    const balance = await db.inventoryStock.findFirstOrThrow({
      where: { resourceId: fixture.resource.id },
    });
    await page
      .getByLabel("Stock balance 1", { exact: true })
      .selectOption(balance.id);
    await page.getByLabel("Quantity 1", { exact: true }).fill("2");
    await page.getByRole("button", { name: "Add resource line" }).click();
    await page
      .getByLabel("Resource 2", { exact: true })
      .selectOption(fixture.resource.id);
    await page
      .getByLabel("Location 2", { exact: true })
      .selectOption(fixture.location.id);
    await page
      .getByLabel("Stock balance 2", { exact: true })
      .selectOption(balance.id);
    await page.getByLabel("Quantity 2", { exact: true }).fill("3");
    await page.getByRole("button", { name: "Review reservation" }).click();
    await expect(
      page.getByRole("heading", { name: "Review reservation" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Confirm reservation" }).click();
    await expect(
      page.getByRole("heading", { name: "Expected resources" }),
    ).toBeVisible();
    await expect(
      page.getByText("Allocation recorded. Inventory is reserved."),
    ).toBeVisible();
    const posted = await db.inventoryStock.findUniqueOrThrow({
      where: { id: balance.id },
    });
    expect(posted).toMatchObject({ reservedQty: 5, availableQty: 5 });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/authority/allocations");
    await expect(
      page.getByRole("heading", { name: "Resource allocations" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  } finally {
    await close();
  }
});

test("team directory, operation setup, request entry and assignment work through the browser", async ({
  browser,
}) => {
  const { admin, authority, close } = await contexts(browser);
  try {
    const fixture = await setup(admin.request, authority.request);
    const warmPage = await authority.newPage();
    await warmPage.goto(`/authority/operations/${fixture.operation.id}`);
    await warmPage.waitForLoadState("networkidle");
    await warmPage.close();
    const suffix = randomUUID().slice(0, 8);
    const teamName = `Volunteer team ${suffix}`;
    const adminPage = await admin.newPage();
    await adminPage.goto("/admin/rescue-teams/new");
    await adminPage.getByLabel("Team name").fill(teamName);
    await adminPage.getByLabel("Team code").fill(`VOL-${suffix}`);
    await adminPage.getByLabel("Organization type").selectOption("VOLUNTEER");
    await adminPage
      .getByRole("button", { name: "Create team", exact: true })
      .click();
    await expect(
      adminPage.getByRole("heading", { name: teamName }),
    ).toBeVisible();
    const team = await db.rescueTeam.findUniqueOrThrow({
      where: { code: `VOL-${suffix.toUpperCase()}` },
    });

    const authorityPage = await authority.newPage();
    await authorityPage.goto("/authority/operations/new");
    const title = `Rescue training plan ${suffix}`;
    await authorityPage.getByLabel("Operation title").fill(title);
    await authorityPage.getByLabel("Priority").selectOption("CRITICAL");
    await authorityPage
      .getByLabel("Affected area")
      .selectOption(assignedAreaId);
    await authorityPage
      .getByLabel("Operational description")
      .fill("Plan a staging area and evacuation transport.");
    await authorityPage
      .getByRole("button", { name: "Create operation", exact: true })
      .click();
    await expect(
      authorityPage.getByRole("heading", { name: title }),
    ).toBeVisible();

    await authorityPage
      .getByLabel("Resource", { exact: true })
      .selectOption(fixture.resource.id);
    await authorityPage
      .getByLabel("Requested quantity", { exact: true })
      .fill("4");
    await authorityPage
      .getByRole("button", { name: "Add request", exact: true })
      .click();
    const requests = authorityPage.getByRole("table", {
      name: "Resource requests",
    });
    await expect(
      requests.getByRole("row").filter({ hasText: fixture.resource.name }),
    ).toContainText("4 pieces");

    await authorityPage
      .getByLabel("Rescue team", { exact: true })
      .selectOption(team.id);
    await authorityPage
      .getByRole("button", { name: "Assign team", exact: true })
      .click();
    await expect(
      authorityPage.getByRole("row").filter({ hasText: teamName }),
    ).toContainText("Assigned");
    const operation = await db.rescueOperation.findFirstOrThrow({
      where: { title },
    });
    expect(operation.priority).toBe("CRITICAL");
    expect(
      await db.auditLog.count({
        where: { entityId: operation.id, action: "RESCUE_TEAM_ASSIGNED" },
      }),
    ).toBe(1);
  } finally {
    await close();
  }
});
