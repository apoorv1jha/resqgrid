import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { origin } from "./origin";

async function loginAsAuthority(page: Page) {
  const token = await (await page.request.get("/api/auth/csrf")).json();
  const callback = await page.request.post("/api/auth/callback/credentials", {
    form: {
      csrfToken: token.csrfToken,
      email: process.env.SEED_AUTHORITY_EMAIL!,
      password: process.env.SEED_AUTHORITY_PASSWORD!,
      callbackUrl: `${origin}/authority`,
    },
    maxRedirects: 0,
  });
  expect(callback.headers().location).toMatch(/\/authority$/);
  // Compile the dev routes before browser interaction to avoid a reload mid-flow.
  await page.request.get("/authority/rescue-demand");
  await page.request.get("/api/rescue-demand");
}

test("citizens submit SOS requests, track status, and authority plans clustered deployment", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const citizen = await browser.newPage({
    baseURL: origin,
    viewport: { width: 375, height: 812 },
  });

  try {
    await citizen.goto("/");
    await citizen.getByLabel("Caller / Affected Person Name *").fill("Test Caller");
    await citizen.getByLabel("Contact Phone Number *").fill("+91 0000000000");
    await citizen.getByLabel("Affected City / Locality *").fill("Patna");
    await citizen
      .getByLabel("Address / Ward / Nearest Landmark *")
      .fill("Near Boring Road Crossing, Block B");
    await citizen.getByLabel("Latitude *").fill("25.6140");
    await citizen.getByLabel("Longitude *").fill("85.1380");
    await citizen.getByLabel("People Stranded *").fill("5");
    await citizen.getByLabel("Elderly / Children / Disabled").fill("2");
    await citizen
      .getByLabel("Situation Description *")
      .fill("Ground floor flooded up to chest height, five family members waiting on terrace.");

    let firstCode = "";
    let requestId = "";
    await citizen.route("**/api/public/rescue-requests", async route => {
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      const { data } = await response.json();
      firstCode = data.trackingCode;
      requestId = data.id;
      await route.abort("failed");
    }, { times: 1 });
    await citizen.getByRole("button", { name: "Submit Rescue Request" }).click();
    await expect(citizen.getByText(/Network error while submitting/)).toBeVisible();
    await citizen.getByRole("button", { name: "Submit Rescue Request" }).click();

    await expect(
      citizen.getByRole("heading", { name: "Rescue Request Registered" }),
    ).toBeVisible({ timeout: 25_000 });
    const trackingCode = (
      await citizen.locator(".civic-receipt-code-box strong").innerText()
    ).trim();
    expect(trackingCode).toBe(firstCode);
    expect(trackingCode).toMatch(/^SOS-\d{4}-[A-F0-9]+$/);

    await citizen.getByRole("button", { name: "Track this request" }).click();
    await expect(
      citizen.getByRole("heading", { name: trackingCode }),
    ).toBeVisible({ timeout: 25_000 });
    await expect(citizen.getByText("***0000")).toBeVisible();
    await expect(citizen.getByText("+91 0000000000")).toHaveCount(0);

    // Confirm mobile public layout has zero horizontal overflow
    await expect
      .poll(() => citizen.evaluate(() => document.documentElement.scrollWidth))
      .toBe(375);

    const db = new PrismaClient();
    const team = await db.rescueTeam.create({ data: { name: "SOS field test team", code: crypto.randomUUID(), organizationType: "VOLUNTEER" } });
    expect(await db.citizenRescueRequest.count({ where: { reporterName: "Test Caller", district: "Patna" } })).toBe(1);
    await db.$disconnect();

    // Authority reviews clustered demand and launches rescue operation
    await loginAsAuthority(page);
    await page.goto("/authority/rescue-demand");
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(/\/authority\/rescue-demand$/, {
      timeout: 25_000,
    });
    await expect(
      page.getByRole("heading", {
        name: "Clustered SOS Demand & Deployment Planner",
      }),
    ).toBeVisible({ timeout: 25_000 });

    await page.getByLabel("Show requests").selectOption("oldest");
    await expect(page.locator("summary").filter({ hasText: trackingCode })).toHaveCount(1);

    const queueRow = page.locator("details").filter({ has: page.locator("summary").filter({ hasText: trackingCode }) });
    await queueRow.locator("summary").click();
    await queueRow.getByRole("link", { name: "Open deployment planner" }).click();
    await page.getByLabel("Assign Available Team").selectOption(team.id);
    await page
      .getByRole("button", { name: "Create Rescue Operation & Assign" })
      .click();
    await expect(page.getByRole("status").filter({ hasText: /Operation OP-/ })).toBeVisible({
      timeout: 45_000,
    });

    const patch = (expectedStatus: string, status: string) => page.request.patch(
      `/api/rescue-requests/${requestId}/status`,
      { headers: { Origin: origin }, data: { expectedStatus, status, note: "Field update confirmed." } },
    );
    await expect(page.locator("summary").filter({ hasText: trackingCode })).toHaveCount(0);
    expect((await patch("TEAM_ASSIGNED", "RESCUE_IN_PROGRESS")).status()).toBe(200);
    expect((await patch("RESCUE_IN_PROGRESS", "RESCUED")).status()).toBe(200);
    expect((await patch("TEAM_ASSIGNED", "RESCUE_IN_PROGRESS")).status()).toBe(409);

    // Citizen tracking reflects the completed rescue and linked operation.
    await citizen.goto("/");
    await citizen.getByRole("tab", { name: /Track Request Status/ }).click();
    await citizen.getByLabel("SOS Reference Tracking Code").fill(trackingCode);
    await citizen.getByRole("button", { name: "Check Status" }).click();
    await expect(citizen.getByText(/OP-/).first()).toBeVisible({
      timeout: 35_000,
    });
  } finally {
    await citizen.close();
  }
});

test("residents can go straight to tracking and back to a rescue request", async ({ page }) => {
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Help during a flood.");
    await page.getByRole("link", {name:"Track a request"}).click();
    await expect(page.getByLabel("SOS Reference Tracking Code")).toBeVisible();
    await page.getByRole("link", {name:"Request rescue", exact:true}).click();
    await expect(page.getByLabel("Caller / Affected Person Name *")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
});
