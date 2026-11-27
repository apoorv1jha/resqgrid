import { randomUUID } from "node:crypto";
import {
  test,
  expect,
  type APIRequestContext,
  type APIResponse,
  type Browser,
  type BrowserContext,
} from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";
import sharp from "sharp";
import { origin } from "./origin";

const db = new PrismaClient();
const roles = {
  admin: "ADMIN",
  authority: "AUTHORITY",
  officer: "GROUND_OFFICER",
  peer: "GROUND_OFFICER",
  outsider: "GROUND_OFFICER",
} as const;
type Identity = keyof typeof roles;
const ids = new Map<Identity, string>();
const sessions = new Map<
  Identity,
  Awaited<ReturnType<BrowserContext["cookies"]>>
>();
let areaId: string;
let otherAreaId: string;

test.beforeAll(async ({ browser }) => {
  for (const identity of Object.keys(roles) as Identity[]) {
    const email = `phase4-${randomUUID()}@test.example`;
    const password = randomUUID();
    const user = await db.user.create({
      data: {
        email,
        passwordHash: await hash(password, 12),
        name: `Delivery ${identity}`,
        role: roles[identity],
      },
    });
    ids.set(identity, user.id);
    const account = await browser.newContext();
    try {
      const { csrfToken } = await (
        await account.request.get("/api/auth/csrf")
      ).json();
      await account.request.post("/api/auth/callback/credentials", {
        form: {
          email,
          password,
          csrfToken,
          callbackUrl: origin,
          json: "true",
        },
      });
      expect((await account.request.get("/api/auth/session")).status()).toBe(
        200,
      );
      sessions.set(identity, await account.cookies());
    } finally {
      await account.close();
    }
  }
  const areas = await Promise.all(
    ["Delivery area", "Other delivery area"].map((name) =>
      db.area.create({
        data: {
          name: `${name} ${randomUUID().slice(0, 8)}`,
          district: "Test",
          state: "Punjab",
        },
      }),
    ),
  );
  [areaId, otherAreaId] = areas.map((area) => area.id);
  for (const identity of ["officer", "peer", "outsider"] as const) {
    await db.fieldAssignment.create({
      data: {
        officerId: ids.get(identity)!,
        assignedById: ids.get("admin")!,
        areaId: identity === "outsider" ? otherAreaId : areaId,
      },
    });
  }
});

test.afterAll(async () => {
  await db.user.updateMany({
    where: { id: { in: [...ids.values()] } },
    data: { isActive: false },
  });
  await db.$disconnect();
});

async function asRole(browser: Browser, identity: Identity) {
  const context = await browser.newContext();
  await context.addCookies(sessions.get(identity)!);
  return context;
}

async function rolesFor(browser: Browser) {
  const [admin, authority, officer, peer, outsider] = await Promise.all(
    (Object.keys(roles) as Identity[]).map((identity) =>
      asRole(browser, identity),
    ),
  );
  return {
    admin,
    authority,
    officer,
    peer,
    outsider,
    close: () =>
      Promise.all([
        admin.close(),
        authority.close(),
        officer.close(),
        peer.close(),
        outsider.close(),
      ]),
  };
}

async function result(response: APIResponse, status = 200) {
  expect(response.status(), await response.text()).toBe(status);
  return (await response.json()).data;
}

function post(
  client: APIRequestContext,
  path: string,
  data: object,
  key: string = randomUUID(),
) {
  return client.post(path, {
    headers: { origin, "Idempotency-Key": key },
    data,
  });
}

async function fixture(admin: APIRequestContext, authority: APIRequestContext) {
  const suffix = randomUUID().slice(0, 8);
  const team = await result(
    await post(admin, "/api/rescue-teams", {
      name: `Delivery team ${suffix}`,
      code: `TEAM-${suffix}`,
      organizationType: "SDRF",
    }),
    201,
  );
  const operation = await result(
    await post(authority, "/api/operations", {
      title: `River operation ${suffix}`,
      areaId,
      priority: "HIGH",
      description: "Planned staging and rescue logistics.",
    }),
    201,
  );
  const category = await result(
    await post(admin, "/api/inventory/categories", {
      name: `Delivery equipment ${suffix}`,
    }),
    201,
  );
  const resource = await result(
    await post(admin, "/api/inventory/resources", {
      name: `Rescue boats ${suffix}`,
      sku: `BOAT-${suffix}`,
      categoryId: category.id,
      unit: "PIECE",
    }),
    201,
  );
  const location = await result(
    await post(admin, "/api/inventory/locations", {
      name: `Supply location ${suffix}`,
      code: `DEPOT-${suffix}`,
      address: "Central road",
      district: "Ludhiana",
      state: "Punjab",
    }),
    201,
  );
  await result(
    await post(admin, "/api/inventory/stock/in", {
      resourceId: resource.id,
      locationId: location.id,
      quantity: 10,
    }),
    201,
  );
  const request = await result(
    await post(authority, `/api/operations/${operation.id}/requests`, {
      resourceId: resource.id,
      requestedQty: 5,
    }),
    201,
  );
  const allocation = await result(
    await post(authority, "/api/allocations", {
      operationId: operation.id,
      rescueTeamId: team.id,
      items: [
        {
          resourceId: resource.id,
          inventoryLocationId: location.id,
          quantity: 5,
          resourceRequestId: request.id,
        },
      ],
    }),
    201,
  );
  const detail = await result(
    await authority.get(`/api/allocations/${allocation.id}`),
  );
  return {
    team,
    operation,
    resource,
    allocation,
    request,
    allocationItemId: detail.items[0].id as string,
    stock: () =>
      db.inventoryStock.findFirstOrThrow({
        where: { resourceId: resource.id },
      }),
  };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;
const draftBody = (setup: Fixture, amount = 5, destination = areaId) => ({
  allocationId: setup.allocation.id,
  destinationAreaId: destination,
  items: [{ allocationItemId: setup.allocationItemId, quantity: amount }],
});
const handover = { handoverNotes: "Handover witnessed at the depot." };

async function sent(
  client: APIRequestContext,
  setup: Fixture,
  destination = areaId,
) {
  const draft = await result(
    await post(client, "/api/dispatches", draftBody(setup, 5, destination)),
    201,
  );
  await result(
    await post(client, `/api/dispatches/${draft.id}/send`, handover),
  );
  return result(await client.get(`/api/dispatches/${draft.id}`));
}

function receipt(
  dispatch: { items: { id: string }[]; version: number },
  receivedQty: number,
  damagedQty = 0,
  confirmExcess = false,
) {
  return {
    observedAt: new Date().toISOString(),
    expectedVersion: dispatch.version,
    items: [
      {
        dispatchItemId: dispatch.items[0].id,
        receivedQty,
        damagedQty,
        confirmExcess,
      },
    ],
  };
}

test("prepared dispatches claim reservations and handover moves stock exactly once", async ({
  browser,
  request,
}) => {
  const access = await rolesFor(browser);
  try {
    const { admin, authority, officer } = access;
    const setup = await fixture(admin.request, authority.request);
    const payload = draftBody(setup, 3);
    expect((await post(request, "/api/dispatches", payload)).status()).toBe(
      401,
    );
    expect(
      (await post(admin.request, "/api/dispatches", payload)).status(),
    ).toBe(403);
    expect(
      (await post(officer.request, "/api/dispatches", payload)).status(),
    ).toBe(403);
    expect(
      (
        await post(authority.request, "/api/dispatches", draftBody(setup, 6))
      ).status(),
    ).toBe(409);
    const draft = await result(
      await post(authority.request, "/api/dispatches", payload),
      201,
    );
    expect(draft.status).toBe("PREPARING");
    expect(await setup.stock()).toMatchObject({
      availableQty: 5,
      reservedQty: 5,
      inTransitQty: 0,
      deliveredQty: 0,
    });
    expect(
      (await officer.request.get(`/api/deliveries/${draft.id}`)).status(),
    ).toBe(404);
    const preparing = await result(
      await authority.request.get(`/api/dispatches/${draft.id}`),
    );
    expect(
      (
        await post(
          officer.request,
          `/api/deliveries/${draft.id}/verify`,
          receipt(preparing, 3),
        )
      ).status(),
    ).toBe(409);
    expect(
      (await post(authority.request, "/api/dispatches", payload)).status(),
    ).toBe(409);
    const another = await result(
      await post(authority.request, "/api/dispatches", draftBody(setup, 2)),
      201,
    );
    await result(
      await post(authority.request, `/api/dispatches/${another.id}/cancel`, {
        reason: "Change the planned vehicle.",
      }),
    );
    const replacement = await result(
      await post(authority.request, "/api/dispatches", draftBody(setup, 2)),
      201,
    );
    const key = randomUUID();
    expect(
      (
        await result(
          await post(
            authority.request,
            `/api/dispatches/${draft.id}/send`,
            handover,
            key,
          ),
        )
      ).status,
    ).toBe("IN_TRANSIT");
    await result(
      await post(
        authority.request,
        `/api/dispatches/${draft.id}/send`,
        handover,
        key,
      ),
    );
    expect(
      (
        await post(
          authority.request,
          `/api/dispatches/${draft.id}/send`,
          handover,
        )
      ).status(),
    ).toBe(409);
    expect(
      (
        await post(authority.request, `/api/dispatches/${draft.id}/cancel`, {
          reason: "Cancel after recorded handover.",
        })
      ).status(),
    ).toBe(409);
    expect(await setup.stock()).toMatchObject({
      availableQty: 5,
      reservedQty: 2,
      inTransitQty: 3,
    });
    await result(
      await post(
        authority.request,
        `/api/dispatches/${replacement.id}/send`,
        handover,
      ),
    );
    expect(await setup.stock()).toMatchObject({
      availableQty: 5,
      reservedQty: 0,
      inTransitQty: 5,
      deliveredQty: 0,
    });
    expect(
      await db.resourceRequest.findUnique({ where: { id: setup.request.id } }),
    ).toMatchObject({ fulfilledQty: 0, dispatchedQty: 5, status: "ALLOCATED" });
    expect(
      await db.inventoryTransaction.count({
        where: { resourceId: setup.resource.id, transactionType: "DISPATCH" },
      }),
    ).toBe(2);
    const earlier = await result(
      await officer.request.get("/api/deliveries/pending"),
    );
    expect(earlier.map((entry: { id: string }) => entry.id)).toContain(
      draft.id,
    );
    expect(
      (await admin.request.get(`/api/dispatches/${draft.id}`)).status(),
    ).toBe(200);
  } finally {
    await access.close();
  }
});

test("partial receipts preserve shortages until officer follow-up and authority review", async ({
  browser,
}) => {
  const access = await rolesFor(browser);
  try {
    const { admin, authority, officer, outsider } = access;
    const setup = await fixture(admin.request, authority.request);
    const dispatch = await sent(authority.request, setup);
    const path = `/api/deliveries/${dispatch.id}`;
    const body = receipt(dispatch, 4);
    expect((await outsider.request.get(path)).status()).toBe(404);
    expect(
      (await post(outsider.request, `${path}/verify`, body)).status(),
    ).toBe(404);
    expect(
      (await post(authority.request, `${path}/verify`, body)).status(),
    ).toBe(403);
    expect((await post(admin.request, `${path}/verify`, body)).status()).toBe(
      403,
    );
    expect(
      (
        await post(officer.request, `${path}/verify`, {
          ...body,
          items: [{ ...body.items[0], expectedQty: 4 }],
        })
      ).status(),
    ).toBe(422);
    const key = randomUUID();
    const verification = await result(
      await post(officer.request, `${path}/verify`, body, key),
      201,
    );
    expect(verification.status).toBe("PARTIAL");
    expect(
      (await result(await post(officer.request, `${path}/verify`, body, key)))
        .id,
    ).toBe(verification.id);
    expect(await setup.stock()).toMatchObject({
      availableQty: 5,
      reservedQty: 0,
      inTransitQty: 0,
      deliveredQty: 4,
      unresolvedQty: 1,
      inUseQty: 0,
    });
    const partial = await result(await officer.request.get(path));
    expect(partial.items[0]).toMatchObject({
      expectedQty: 5,
      outstandingQty: 1,
      unresolvedQty: 1,
    });
    const issues = await result(
      await authority.request.get(
        `/api/discrepancies?resourceId=${setup.resource.id}`,
      ),
    );
    expect(issues).toHaveLength(1);
    const shortage = issues[0];
    expect(shortage).toMatchObject({
      discrepancyType: "SHORTAGE",
      remainingQty: 1,
      status: "OPEN",
    });
    const notifications = await result(
      await authority.request.get("/api/deliveries/notifications?pageSize=50"),
    );
    expect(notifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          eventType: "SHORTAGE_REPORTED",
          dispatch: expect.objectContaining({ id: dispatch.id }),
        }),
      ]),
    );
    const summary = await result(
      await authority.request.get(
        `/api/deliveries/summary?resourceId=${setup.resource.id}&areaId=${areaId}`,
      ),
    );
    expect(summary).toMatchObject({
      dispatchedItems: 1,
      partiallyVerified: 1,
      openDiscrepancies: 1,
      shortages: [{ id: setup.resource.id, unit: "PIECE", quantity: 1 }],
    });
    const issuePath = `/api/discrepancies/${shortage.id}`;
    const resolve = {
      action: "FOLLOW_UP_RECEIVED",
      notes: "Physical follow-up receipt reviewed.",
    };
    expect(
      (await post(authority.request, `${issuePath}/resolve`, resolve)).status(),
    ).toBe(409);
    expect(
      (await post(officer.request, `${issuePath}/resolve`, resolve)).status(),
    ).toBe(403);
    await result(
      await post(authority.request, `${issuePath}/request-reverification`, {
        notes: "Please confirm the follow-up delivery.",
      }),
    );
    const officerNotes = await result(
      await officer.request.get("/api/deliveries/notifications?pageSize=50"),
    );
    expect(
      officerNotes.map((note: { eventType: string }) => note.eventType),
    ).toContain("REVERIFICATION_REQUESTED");
    await result(
      await post(officer.request, `${path}/verify`, receipt(partial, 1)),
      201,
    );
    await result(
      await post(authority.request, `${issuePath}/resolve`, resolve),
    );
    expect((await result(await officer.request.get(path))).status).toBe(
      "VERIFIED",
    );
    const items = await result(
      await officer.request.get(`${path}/verifications`),
    );
    expect(items).toHaveLength(2);
    expect(
      items.map(
        (row: { items: { receivedQty: number }[] }) => row.items[0].receivedQty,
      ),
    ).toEqual([1, 4]);
    expect(await setup.stock()).toMatchObject({
      availableQty: 5,
      deliveredQty: 5,
      unresolvedQty: 0,
      inUseQty: 0,
    });
    const ledger = await db.inventoryTransaction.findMany({
      where: { referenceType: "DISPATCH", referenceId: dispatch.id },
    });
    expect(ledger.map((entry) => entry.transactionType).sort()).toEqual([
      "DISPATCH",
      "RECEIVE_DELIVERY",
      "RECEIVE_DELIVERY",
      "REPORT_SHORTAGE",
    ]);
    const sum = (state: unknown) =>
      Object.values(state as Record<string, number>).reduce(
        (total, quantity) => total + quantity,
        0,
      );
    expect(
      ledger.every(
        (row) => sum(row.beforeState) === 10 && sum(row.afterState) === 10,
      ),
    ).toBe(true);
    expect(
      await db.auditLog.count({
        where: { entityId: dispatch.id, action: "DISCREPANCY_RESOLVED" },
      }),
    ).toBe(1);
    expect((await authority.request.get("/api/audit")).status()).toBe(403);
    expect(
      (await admin.request.get("/api/audit?search=DISCREPANCY")).status(),
    ).toBe(200);
  } finally {
    await access.close();
  }
});

test("damage is quarantined, excess is reported separately, and simultaneous verification cannot over-credit", async ({
  browser,
}) => {
  const access = await rolesFor(browser);
  try {
    const { admin, authority, officer, peer } = access;
    const setup = await fixture(admin.request, authority.request);
    const dispatch = await sent(authority.request, setup);
    const path = `/api/deliveries/${dispatch.id}/verify`;
    expect(
      (await post(officer.request, path, receipt(dispatch, 1, 2))).status(),
    ).toBe(422);
    expect(
      (await post(officer.request, path, receipt(dispatch, 7, 2))).status(),
    ).toBe(409);
    await result(
      await post(officer.request, path, receipt(dispatch, 7, 2, true)),
      201,
    );
    const reports = await result(
      await authority.request.get(
        `/api/discrepancies?resourceId=${setup.resource.id}`,
      ),
    );
    expect(
      reports
        .map((row: { discrepancyType: string; reportedQty: number }) => [
          row.discrepancyType,
          row.reportedQty,
        ])
        .sort(),
    ).toEqual([
      ["DAMAGED", 2],
      ["EXCESS", 2],
    ]);
    expect(await setup.stock()).toMatchObject({
      availableQty: 5,
      inTransitQty: 0,
      deliveredQty: 3,
      quarantinedQty: 2,
      maintenanceQty: 0,
    });
    const next = await fixture(admin.request, authority.request);
    const competing = await sent(authority.request, next);
    const competingPath = `/api/deliveries/${competing.id}/verify`;
    const responses = await Promise.all([
      post(officer.request, competingPath, receipt(competing, 4)),
      post(peer.request, competingPath, receipt(competing, 3)),
    ]);
    expect(responses.map((response) => response.status()).sort()).toEqual([
      201, 409,
    ]);
    const stock = await next.stock();
    expect([3, 4]).toContain(stock.deliveredQty);
    expect(stock.deliveredQty + (stock.unresolvedQty ?? 0)).toBe(5);
    expect(
      await db.deliveryVerification.count({
        where: { dispatchId: competing.id },
      }),
    ).toBe(1);
  } finally {
    await access.close();
  }
});

test("evidence is normalized, private, area-scoped and attached to an immutable verification", async ({
  browser,
  request,
}) => {
  const access = await rolesFor(browser);
  try {
    const { admin, authority, officer, outsider } = access;
    const setup = await fixture(admin.request, authority.request);
    const dispatch = await sent(authority.request, setup);
    const png = await sharp({
      create: { width: 4, height: 4, channels: 3, background: "#336699" },
    })
      .png()
      .toBuffer();
    function upload(client: APIRequestContext, buffer: Buffer = png) {
      return client.post("/api/delivery-evidence/upload", {
        headers: { origin },
        multipart: {
          dispatchId: dispatch.id,
          file: {
            name: "field_observation.png",
            mimeType: "image/png",
            buffer,
          },
        },
      });
    }
    expect((await upload(request)).status()).toBe(401);
    expect((await upload(authority.request)).status()).toBe(403);
    expect((await upload(outsider.request)).status()).toBe(404);
    expect(
      (await upload(officer.request, Buffer.from("invalid image"))).status(),
    ).toBe(422);
    const evidence = await result(await upload(officer.request), 201);
    expect(evidence).toMatchObject({
      mimeType: "image/jpeg",
      fileName: "field_observation.jpg",
    });
    expect(evidence).not.toHaveProperty("fileKey");
    const download = `/api/delivery-evidence/${evidence.id}`;
    expect((await authority.request.get(download)).status()).toBe(404);
    const path = `/api/deliveries/${dispatch.id}/verify`;
    await result(
      await post(officer.request, path, {
        ...receipt(dispatch, 4),
        evidenceIds: [evidence.id],
      }),
      201,
    );
    expect((await request.get(download)).status()).toBe(401);
    expect((await outsider.request.get(download)).status()).toBe(404);
    const photo = await admin.request.get(download);
    expect(photo.status()).toBe(200);
    expect(photo.headers()["content-type"]).toBe("image/jpeg");
    expect(photo.headers()["content-disposition"]).toContain("attachment");
    expect(photo.headers()["cache-control"]).toBe("private, no-store");
    expect((await sharp(await photo.body()).metadata()).format).toBe("jpeg");
    expect(
      await db.auditLog.count({
        where: { entityId: evidence.id, action: "DELIVERY_EVIDENCE_UPLOADED" },
      }),
    ).toBe(1);
    expect(
      await db.auditLog.count({
        where: {
          entityId: evidence.id,
          action: "DELIVERY_EVIDENCE_DOWNLOADED",
        },
      }),
    ).toBe(1);
    const after = await result(
      await officer.request.get(`/api/deliveries/${dispatch.id}`),
    );
    expect(
      (
        await post(officer.request, path, {
          ...receipt(after, 1),
          evidenceIds: [evidence.id],
        })
      ).status(),
    ).toBe(409);
  } finally {
    await access.close();
  }
});

test("authority prepares and sends a dispatch, then officer verifies it through the mobile workflow", async ({
  browser,
}) => {
  const access = await rolesFor(browser);
  try {
    const { admin, authority, officer } = access;
    const setup = await fixture(admin.request, authority.request);
    const page = await authority.newPage();
    await page.goto(
      `/authority/dispatches/new?allocationId=${setup.allocation.id}`,
    );
    await page
      .getByLabel(`Dispatch quantity for ${setup.resource.name}`)
      .fill("5");
    await page.getByRole("button", { name: "Review dispatch" }).click();
    await expect(
      page.getByRole("heading", { name: "Review dispatch" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Confirm dispatch" }).click();
    await expect(
      page.getByRole("button", { name: "Record handover" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Record handover" }).click();
    await page.getByLabel("Handover record").fill(handover.handoverNotes);
    await page.getByRole("button", { name: "Review handover" }).click();
    await page.getByRole("button", { name: "Mark in transit" }).click();
    await expect(page.getByText("In transit", { exact: true })).toBeVisible();

    const dispatch = await db.dispatch.findFirstOrThrow({
      where: { allocationId: setup.allocation.id },
    });
    const field = await officer.newPage();
    await field.setViewportSize({ width: 390, height: 844 });
    await field.goto(`/officer/deliveries/${dispatch.id}`);
    await field.getByRole("link", { name: "Verify delivery" }).click();
    await expect(
      field.getByRole("heading", { name: "Verify physical delivery" }),
    ).toBeVisible();
    await field.waitForLoadState("networkidle");
    expect(
      await field.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await field
      .getByLabel(`Physically received · ${setup.resource.name}`)
      .fill("4");
    await field.getByRole("button", { name: "Review verification" }).click();
    await expect(
      field.getByRole("heading", { name: "Confirm field verification" }),
    ).toBeVisible();
    await field.getByRole("button", { name: "Submit verification" }).click();
    await expect(
      field.getByText("Verification recorded.", { exact: true }),
    ).toBeVisible();
    expect(await setup.stock()).toMatchObject({
      availableQty: 5,
      deliveredQty: 4,
      unresolvedQty: 1,
    });
    await field.goto("/officer/deliveries");
    await expect(
      field.getByRole("heading", { name: "Delivery notifications" }),
    ).toBeVisible();
  } finally {
    await access.close();
  }
});
