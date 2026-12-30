import { expect, test, type Page } from "@playwright/test";

async function searchFor(page: Page, query: string) {
  const box = page.getByPlaceholder("Anything or @handle");
  await box.fill(query);
  await page.getByRole("button", { name: "Generate" }).click();
  await page.waitForURL(/\/edit\/[^/]+$/, { timeout: 20000 });
}

async function expectCardsVisible(page: Page) {
  const tile = page.locator(".tile").first();
  await expect(tile).toBeAttached({ timeout: 45000 });
  await expect
    .poll(async () => {
      const box = await tile.boundingBox();
      return box && box.width > 20 && box.height > 20 ? "laid-out" : "blank";
    }, { timeout: 15000 })
    .toBe("laid-out");
  // Cards fade in, so wait for the fade rather than sampling the first frame.
  await expect.poll(() => tile.evaluate((el) => Number(getComputedStyle(el).opacity)), { timeout: 15000 }).toBeGreaterThan(0.2);
  const metrics = await tile.evaluate((el) => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return {
      width: rect.width,
      height: rect.height,
      opacity: Number(style.opacity),
      visibility: style.visibility,
      transform: style.transform,
    };
  });
  expect(metrics.width).toBeGreaterThan(20);
  expect(metrics.height).toBeGreaterThan(20);
  expect(metrics.opacity).toBeGreaterThan(0.2);
  expect(metrics.visibility).toBe("visible");
  expect(metrics.transform).not.toBe("none");
  await expect(tile).toBeVisible();
}

test("a saved edit page opened directly shows visible cards", async ({ page, context }) => {
  await page.goto("/");
  await searchFor(page, "ocean");
  await expect(page.locator("#status")).not.toHaveText("Searching", { timeout: 45000 });
  await expectCardsVisible(page);
  const editUrl = page.url();

  const direct = await context.newPage();
  await direct.goto(editUrl);
  await expect(direct).toHaveURL(editUrl);
  await expectCardsVisible(direct);
  await direct.reload();
  await expect(direct).toHaveURL("/");
  await expect(direct.getByPlaceholder("Anything or @handle")).toHaveValue("");
  await expect(direct.locator(".tile")).toHaveCount(0);
  await expect(direct.getByRole("link", { name: "Continue: ocean" })).toBeVisible();
  await direct.close();
});

test("a published page refresh keeps the saved cards", async ({ page }) => {
  await page.goto("/");
  await searchFor(page, "ocean");
  await expect(page.locator("#status")).not.toHaveText("Searching", { timeout: 45000 });
  await expectCardsVisible(page);

  const handle = `pub${Date.now().toString(36)}`;
  const email = `${handle}@example.com`;
  const password = "preview-pass-123";
  await page.getByRole("button", { name: "Publish" }).click();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("Page name").fill(handle);
  await page.getByLabel("I have the right to publish this page").check();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await page.waitForURL(new RegExp(`/${handle}$`), { timeout: 20000 });
  await expectCardsVisible(page);

  await page.reload();
  await expect(page).toHaveURL(new RegExp(`/${handle}$`));
  await expectCardsVisible(page);
});
