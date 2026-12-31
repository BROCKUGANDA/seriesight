import { expect, test, type Page } from "@playwright/test";

async function enterFixtureDemo(page: Page) {
  await page.goto("/signin");
  await page.getByRole("button", { name: "Enter fixture demo" }).click();
  await expect(page.getByRole("heading", { name: "Prepare with the series in view." })).toBeVisible({ timeout: 20_000 });
}

async function createDraft(page: Page, format: "BO1" | "BO3" | "BO5", mode: "none" | "hard" | "soft") {
  await page.goto("/draft");
  await expect(page.getByRole("heading", { name: "Draft Room" })).toBeVisible();
  await page.getByLabel("Series format").selectOption(format);
  await page.getByLabel("Fearless mode").selectOption(mode);
  await page.getByRole("button", { name: "Create draft session" }).click();
  await expect(page.getByRole("group", { name: "Champion availability" })).toBeVisible({ timeout: 20_000 });
}

async function actionCount(page: Page): Promise<number> {
  const text = await page.getByText(/\/20 actions/).first().textContent();
  return Number(text?.match(/(\d+)\/20/)?.[1] ?? 0);
}

async function completeCurrentGameViaUi(page: Page) {
  let count = await actionCount(page);
  while (count < 20) {
    const available = page.locator('button[aria-label*=", available"]').first();
    await expect(available).toBeVisible();
    await available.click();
    const lock = page.getByRole("button", { name: /Lock (ban|pick)/ });
    await expect(lock).toBeEnabled();
    await lock.click();
    count += 1;
    await expect(page.getByText(`${count}/20 actions`, { exact: false })).toBeVisible({ timeout: 20_000 });
  }

  const roleSelects = page.locator('select[aria-label^="Assign role to"]');
  await expect(roleSelects).toHaveCount(10);
  for (let index = 0; index < 10; index += 1) {
    const select = roleSelects.nth(index);
    await select.selectOption({ index: 1 });
    await expect(select).toHaveValue(/TOP|JUNGLE|MID|BOT|SUPPORT/);
  }

  const finalize = page.getByRole("button", { name: "Finalize game" });
  await expect(finalize).toBeEnabled();
  await finalize.click();
  await expect(page.getByRole("button", { name: /Start Game \d/ })).toBeVisible({ timeout: 20_000 });
}

test("judge demo opens the Command Center and canonical path routes", async ({ page }) => {
  await enterFixtureDemo(page);
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Prepare with the series in view." })).toBeVisible();
  await expect(page.locator('canvas, svg[aria-label="Seriesight aperture mark"]').first()).toBeVisible();
  await page.goto("/scouting");
  await expect(page.getByRole("heading", { name: "Opponent Intelligence" })).toBeVisible();
});

test("opponent scouting exposes evidence and the live evidence graph", async ({ page }) => {
  await enterFixtureDemo(page);

  await page.goto("/scouting");
  await expect(page.getByRole("heading", { name: "Opponent Intelligence" })).toBeVisible();
  await expect(page.getByText("Signature tendencies")).toBeVisible();

  const evidenceChip = page.locator('button[aria-label^="Open evidence record"]').first();
  await evidenceChip.click();
  await expect(page.getByText("Metric definition")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.goto("/evidence");
  await expect(page.getByRole("heading", { name: "Evidence Ledger" })).toBeVisible();
  await page.getByRole("tab", { name: "Graph" }).click();
  await expect(page.getByRole("heading", { name: "Evidence Graph" })).toBeVisible();
  await expect(page.getByText("Nodes", { exact: true })).toBeVisible();
});

test("draft room creates a BO5, completes Game 1 and shows composition analysis", async ({ page }) => {
  await enterFixtureDemo(page);
  await createDraft(page, "BO5", "hard");

  await page.locator('button[aria-label*=", available"]').first().click();
  await page.getByRole("button", { name: /Lock (ban|pick)/ }).click();
  await expect(page.getByText("1/20 actions", { exact: false })).toBeVisible();
  await expect(page.getByText("Composition balance")).toBeVisible();
  await expect(page.getByText("Role coverage:")).toBeVisible();

  await page.getByRole("button", { name: "Save draft session" }).click();
  await expect(page.getByText(/Saved v\d+ ·/)).toBeVisible({ timeout: 20_000 });

  await page.reload();
  await expect(page.getByRole("heading", { name: "Draft Room" })).toBeVisible();
  await page.getByRole("button", { name: /Resume session/ }).first().click();
  await expect(page.getByText("1/20 actions", { exact: false })).toBeVisible({ timeout: 20_000 });

  await completeCurrentGameViaUi(page);
  await expect(page.getByRole("button", { name: /Start Game 2/ })).toBeVisible();
});

test("series lab previews the next game and can reset the series", async ({ page }) => {
  test.setTimeout(180_000);
  await enterFixtureDemo(page);
  await page.goto("/series-lab");
  await expect(page.getByRole("heading", { name: "Series Lab" })).toBeVisible();
  await page.getByRole("button", { name: "Create series board" }).click();
  await expect(page.getByRole("heading", { name: "Series board" })).toBeVisible({ timeout: 20_000 });

  await page.locator('#primary-navigation a[href="/draft"]').first().click();
  await expect(page.getByRole("heading", { name: "Draft Room" })).toBeVisible();
  await completeCurrentGameViaUi(page);

  await page.locator('#primary-navigation a[href="/series-lab"]').first().click();
  await expect(page.getByRole("heading", { name: "Series Lab" })).toBeVisible();
  await expect(page.getByText("Game 2 preview")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Opponent tendencies under reduced pool")).toBeVisible();
  await expect(page.getByText("Recomputed alternatives")).toBeVisible();
  await expect(page.getByText(/Opponent picks ·/).first()).toBeVisible();

  await page.getByRole("button", { name: "Reset series" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Reset series" }).click();
  await expect(page.getByText("Game 2 preview")).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Series board" })).toBeVisible();
});

test("draft room cancels a series and locks the board", async ({ page }) => {
  await enterFixtureDemo(page);
  await createDraft(page, "BO5", "hard");
  await page.getByRole("button", { name: "Cancel series" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel series" }).click();
  await expect(page.getByText(/Series cancelled — this board is locked/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Cancel series" })).toBeDisabled();
  await page.locator('#primary-navigation a[href="/series-lab"]').first().click();
  await expect(page.getByRole("heading", { name: "Series Lab" })).toBeVisible();
  await expect(page.getByText("This series is cancelled and locked.", { exact: false })).toBeVisible();
});

test("draft room carries Hard Fearless restrictions into Game 2 and Game 3", async ({ page }) => {
  await enterFixtureDemo(page);
  await createDraft(page, "BO5", "hard");

  await completeCurrentGameViaUi(page);
  await page.getByRole("button", { name: /Start Game 2/ }).click();
  await expect(page.getByText(/Game 2 · our side/)).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('button[aria-label*="Hard Fearless"]').first()).toBeVisible();

  await completeCurrentGameViaUi(page);
  await page.getByRole("button", { name: /Start Game 3/ }).click();
  await expect(page.getByText(/Game 3 · our side/)).toBeVisible({ timeout: 20_000 });
});

test("data-source failure leaves the fixture workspace usable", async ({ page }) => {
  await enterFixtureDemo(page);
  await page.route("**/api/data-sources", async (route) => {
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({
        success: false,
        data: null,
        meta: { requestId: "e2e-provider-outage", generatedAt: new Date().toISOString() },
        error: {
          code: "PROVIDER_UNAVAILABLE",
          message: "Data source temporarily unavailable.",
          retryable: true,
          recovery: "Retry shortly or continue with the fixture workspace.",
        },
      }),
    });
  });

  await page.goto("/data-sources");
  await expect(page.getByRole("heading", { name: "Data Sources" })).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "PROVIDER_UNAVAILABLE" })).toContainText("PROVIDER_UNAVAILABLE");
  await expect(page.getByRole("button", { name: "Retry" })).toBeVisible();

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Prepare with the series in view." })).toBeVisible();
});

test("draft undo, redo and stale-version rejection keep the board intact", async ({ page }) => {
  await enterFixtureDemo(page);
  await createDraft(page, "BO3", "hard");

  await page.locator('button[aria-label*=", available"]').first().click();
  await page.getByRole("button", { name: /Lock (ban|pick)/ }).click();
  await expect(page.getByText("1/20 actions", { exact: false })).toBeVisible();

  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("No actions yet — the board is empty and validated.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("button", { name: "Redo" })).toBeEnabled();
  await page.getByRole("button", { name: "Redo" }).click();
  await expect(page.getByText("1/20 actions", { exact: false })).toBeVisible({ timeout: 20_000 });

  const sessionsResponse = await page.request.get("/api/draft/sessions");
  expect(sessionsResponse.ok()).toBeTruthy();
  const sessionsJson = await sessionsResponse.json();
  const session = sessionsJson.data[0] as { id: string; stateVersion: number };
  expect(session).toBeTruthy();

  const stale = await page.request.post(`/api/draft/sessions/${session.id}/actions`, {
    headers: { origin: new URL(page.url()).origin },
    data: { type: "ban", championId: "kalista", expectedStateVersion: 1 },
  });
  expect(stale.status()).toBe(409);
  const staleJson = await stale.json();
  expect(staleJson.error.code).toBe("DRAFT_STALE_VERSION");
  await expect(page.getByText("1/20 actions", { exact: false })).toBeVisible();
});

test("normal and demo users cannot access admin routes", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/signin\?next=%2Fadmin/);
  await page.getByRole("button", { name: "Enter fixture demo" }).click();
  await expect(page.getByRole("heading", { name: "Prepare with the series in view." })).toBeVisible({ timeout: 20_000 });

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/dashboard\?access=admin_required/);
  await expect(page.getByText("Access denied — administrator access is required")).toBeVisible();
  const api = await page.request.get("/api/admin/overview");
  expect(api.status()).toBe(403);
  expect((await api.json()).error.code).toBe("ACCESS_DENIED");
  await page.goto("/access-denied");
  await expect(page.getByText("403")).toBeVisible();
  await page.goto("/service-unavailable");
  await expect(page.getByText("503")).toBeVisible();
});

test("reduced motion renders the SVG Series Core fallback", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await enterFixtureDemo(page);
  await expect(page.getByRole("img", { name: "Seriesight aperture mark" })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("New Year arena theme is dark-only and JetBrains Mono-led", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Draft the next game with the whole series in view." })).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/dark/);
  const fontFamily = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  expect(fontFamily).toContain("JetBrains Mono");
  await expect(page.locator(".newyear-badge").first()).toBeVisible();
  await expect(page.locator(".ny-burst").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /light mode|theme/i })).toHaveCount(0);
});
