import { expect, test, type Page } from "@playwright/test";

async function enterFixtureDemo(page: Page) {
  await page.goto("/#/signin");
  await page.getByRole("button", { name: "Enter fixture demo" }).click();
  await expect(page.getByRole("heading", { name: "Prepare with the series in view." })).toBeVisible({ timeout: 20_000 });
}

test("judge demo opens scouting evidence and the live evidence graph", async ({ page }) => {
  await enterFixtureDemo(page);

  await page.goto("/#/scouting");
  await expect(page.getByRole("heading", { name: "Opponent Intelligence" })).toBeVisible();
  await expect(page.getByText("Signature tendencies")).toBeVisible();

  const evidenceChip = page.locator('button[aria-label^="Open evidence record"]').first();
  await evidenceChip.click();
  await expect(page.getByText("Metric definition")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/#/evidence");
  await expect(page.getByRole("heading", { name: "Evidence Ledger" })).toBeVisible();
  await page.getByRole("tab", { name: "Graph" }).click();
  await expect(page.getByRole("heading", { name: "Evidence Graph" })).toBeVisible();
  await expect(page.getByText("Nodes", { exact: true })).toBeVisible();
});

test("draft room creates a BO5 session, locks a ban and undoes it", async ({ page }) => {
  await enterFixtureDemo(page);

  await page.goto("/#/draft");
  await expect(page.getByRole("heading", { name: "Draft Room" })).toBeVisible();
  await page.getByRole("button", { name: "Create draft session" }).click();

  await expect(page.getByRole("group", { name: "Champion availability" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Draft event history")).toBeVisible();

  await page.locator('button[aria-label*=", available"]').first().click();
  await page.getByRole("button", { name: /Lock ban/ }).click();
  await expect(page.getByText(/BAN · BLUE/)).toBeVisible({ timeout: 20_000 });

  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("No actions yet — the board is empty and validated.")).toBeVisible({ timeout: 20_000 });
});

test("series lab opens persisted decision tree and risk radar calculates live findings", async ({ page }) => {
  await enterFixtureDemo(page);

  await page.goto("/#/series-lab");
  await expect(page.getByRole("heading", { name: "Series Lab" })).toBeVisible();
  await page.getByRole("button", { name: "Create series board" }).click();

  await expect(page.getByRole("tab", { name: "Decision tree" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("tab", { name: "Decision tree" }).click();
  await expect(page.getByText("Series decision tree")).toBeVisible();
  await expect(page.getByText("No scenarios yet")).toBeVisible();

  await page.goto("/#/risk-radar");
  await expect(page.getByRole("heading", { name: "Draft Risk Radar" })).toBeVisible();
  await expect(page.getByText(/\d+ finding/)).toBeVisible({ timeout: 20_000 });
});
