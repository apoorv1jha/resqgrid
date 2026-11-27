import { expect, test, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { origin } from "./origin";

const db = new PrismaClient();
const baseURL = origin;

async function signIn(page: Page, role: "AUTHORITY" | "OFFICER") {
  const token = await (await page.request.get("/api/auth/csrf")).json();
  const callback = await page.request.post("/api/auth/callback/credentials", {
    form: {
      csrfToken: token.csrfToken,
      email: process.env[`SEED_${role}_EMAIL`]!,
      password: process.env[`SEED_${role}_PASSWORD`]!,
      callbackUrl: baseURL + (role === "AUTHORITY" ? "/authority" : "/officer"),
    },
    maxRedirects: 0,
  });
  expect(callback.headers().location).toMatch(/\/(authority|officer)$/);
}

test.afterAll(() => db.$disconnect());

test("staff review controls what appears on the public information hub", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const resident = await browser.newPage({
    baseURL,
    viewport: { width: 375, height: 812 },
  });
  const officer = await browser.newPage({ baseURL });
  try {
    await resident.goto("/");
    await expect(
      resident.getByRole("note").filter({ hasText: "DEMO DATA ONLY" }),
    ).toHaveCount(0);
    await expect(
      resident.getByRole("heading", {
        name: "DEMO ONLY: Sample flood information update",
      }),
    ).toHaveCount(0);
    await expect(
      resident.getByText("No updates have been published for this view."),
    ).toBeVisible();

    await resident.goto("/public-information");
    await expect(resident).toHaveURL(/\/login$/, { timeout: 15_000 });
    await signIn(officer, "OFFICER");
    await officer.goto("/public-information");
    await expect(officer).toHaveURL(/\/officer\?access=denied$/, {
      timeout: 15_000,
    });

    await signIn(page, "AUTHORITY");
    await page.goto("/public-information");
    await page.getByLabel("District").fill("Demo district");
    await page.getByLabel("Title").fill("Test alert for Demo district");
    await page
      .getByLabel("Public details")
      .fill("Example flood update for this isolated test.");
    await page.getByLabel("Official source").fill("Test control room");
    await page
      .getByLabel("Expiry date")
      .fill(new Date(Date.now() + 86400000).toISOString().slice(0, 10));
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(
      page.getByRole("status").getByText(/Draft saved/),
    ).toBeVisible();

    await resident.goto("/");
    await expect(
      resident.getByText("Test alert for Demo district"),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Publish", exact: true }).click();
    await expect(
      page.getByRole("status").getByText(/Published to the public page/),
    ).toBeVisible();

    await db.publicBulletin.createMany({
      data: [
        {
          kind: "ALERT",
          title: "Expired test alert",
          details: "Expired example",
          source: "Test control room",
          district: "Demo district",
          publishedAt: new Date(0),
          expiresAt: new Date(1),
        },
        {
          kind: "CAMP",
          title: "Separate district camp",
          details: "Camp example",
          source: "Test control room",
          district: "Other district",
          publishedAt: new Date(),
        },
      ],
    });

    await resident.reload();
    await expect(
      resident.getByRole("heading", { name: "Test alert for Demo district" }),
    ).toBeVisible();
    await expect(resident.getByText("Expired test alert")).toHaveCount(0);
    await resident.getByLabel("District").selectOption("Demo district");
    await resident.getByRole("button", { name: "Apply" }).click();
    await expect(resident).toHaveURL(/district=Demo\+district/);
    await expect(resident.getByText("Separate district camp")).toHaveCount(0);
    await expect
      .poll(() => resident.evaluate(() => document.documentElement.scrollWidth))
      .toBe(375);

    const testBulletin = page
      .getByRole("listitem")
      .filter({ hasText: "Test alert for Demo district" });
    await testBulletin
      .getByRole("button", { name: "Withdraw", exact: true })
      .click();
    await expect(
      page.getByRole("status").getByText(/Removed from the public page/),
    ).toBeVisible();
    await resident.reload();
    await expect(
      resident.getByText("Test alert for Demo district"),
    ).toHaveCount(0);
  } finally {
    await Promise.all([resident.close(), officer.close()]);
  }
});
