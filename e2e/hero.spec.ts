import { expect, test, type Page } from "@playwright/test";

async function openResults(page: Page) {
  await page.goto("/");
  await page.getByPlaceholder("Anything or @handle").fill("ocean");
  await page.getByRole("button", { name: "Generate" }).click();
  await page.waitForURL(/\/edit\/[^/]+$/, { timeout: 20000 });
  await expect(page.locator("#status")).toHaveText(/^\d+ results/, { timeout: 60000 });
  await expect(page.locator(".tile").nth(5)).toBeVisible();
}
async function pick(page: Page, layout: string) {
  await page.locator("#layoutBtn").click();
  await page.locator("#menu").getByRole("menuitemradio", { name: layout, exact: true }).click();
  await page.locator("#layoutBtn").click();
  await page.waitForTimeout(1200);
}
const firstRow = (page: Page) => page.locator(".tile").evaluateAll((all) => Math.min(...all.map((el) => el.getBoundingClientRect().top + window.scrollY)));
const heroEnd = (page: Page) => page.locator("#pagehero").evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);

test("the hero opens with a title, makes room above the cards, and can float over them or be switched off", async ({ page }) => {
  await openResults(page);
  await page.locator("#heroBtn").click();
  const panel = page.getByRole("dialog", { name: "Hero" });
  await expect(page.locator("#pagehero h1")).toHaveText("Ocean");
  await page.waitForTimeout(1200);
  expect(await firstRow(page)).toBeGreaterThanOrEqual(await heroEnd(page));
  await panel.getByRole("button", { name: "Look" }).click();
  await panel.getByRole("button", { name: "Over cards" }).click();
  await page.waitForTimeout(1200);
  expect(await firstRow(page)).toBeLessThan(40);
  await panel.getByRole("switch", { name: "Show hero" }).uncheck();
  await expect(page.locator("#pagehero")).toHaveCount(0);
});

test("clicking a part of the hero opens its field, and typing is one step in Undo", async ({ page }) => {
  await openResults(page);
  await page.locator("#heroBtn").click();
  await page.waitForTimeout(1000);
  await page.locator("#heroBtn").click();
  await expect(page.locator("#heropanel")).toHaveCount(0);
  await page.locator("#pagehero h1").click();
  const title = page.locator('[name="hero-title"]');
  await expect(title).toBeFocused();
  await title.press("ControlOrMeta+a");
  await title.pressSequentially("Under the sea");
  await expect(page.locator("#pagehero h1")).toHaveText("Under the sea");
  await page.locator("#heropanel").getByRole("button", { name: "Undo" }).click();
  await expect(page.locator("#pagehero h1")).toHaveText("Ocean");
});

test("cards can still be dragged and opened under a hero, flat and in 3D", async ({ page, context }) => {
  await openResults(page);
  await pick(page, "Grid");
  await page.locator("#heroBtn").click();
  await page.waitForTimeout(1200);
  await page.locator("#heroBtn").click();
  const order = () => page.locator(".tile").evaluateAll((all) => all.map((el) => ({ id: (el as HTMLElement).dataset.id, box: el.getBoundingClientRect() })).sort((a, b) => Math.round(a.box.y - b.box.y) || a.box.x - b.box.x).map((row) => row.id));
  const before = await order();
  const centre = async (id: string) => {
    const box = (await page.locator(`.tile[data-id="${id}"]`).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const from = await centre(before[0]!);
  const to = await centre(before[2]!);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.waitForTimeout(900);
  expect((await order())[2]).toBe(before[0]);
  await pick(page, "Arc");
  const at = await page.evaluate(() => {
    for (let y = innerHeight - 110; y > innerHeight / 2; y -= 10) if (document.elementFromPoint(innerWidth / 2, y)?.closest("a.front")) return { x: innerWidth / 2, y };
    return null;
  });
  expect(at).not.toBeNull();
  const opened = context.waitForEvent("page");
  await page.mouse.click(at!.x, at!.y);
  await (await opened).close();
});

test("a published page shows the hero with working links and leaves out unfinished or unsafe ones", async ({ page }) => {
  await openResults(page);
  await page.locator("#heroBtn").click();
  const panel = page.getByRole("dialog", { name: "Hero" });
  for (const [label, url] of [["Follow", "instagram.com/sea"], ["Bad", "javascript:alert(1)"], ["Empty", ""]] as const) {
    await panel.getByRole("button", { name: "Add a button" }).click();
    await panel.getByPlaceholder("Label").last().fill(label);
    await panel.getByPlaceholder("Link or email").last().fill(url);
  }
  await panel.getByRole("button", { name: "Add an icon link" }).click();
  await panel.getByPlaceholder("instagram.com/you").fill("me@sea.com");
  await page.waitForTimeout(1500);
  const handle = `hero${Date.now().toString(36)}`;
  await page.locator("#pub").click();
  await page.getByLabel("Email").fill(`${handle}@example.com`);
  await page.getByLabel("Password").fill("preview-pass-123");
  await page.getByLabel("Page name").fill(handle);
  await page.getByLabel("I have the right to publish this page").check();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await page.waitForURL(new RegExp(`/${handle}$`), { timeout: 20000 });
  await expect(page.locator("#pagehero h1")).toHaveText("Ocean");
  await expect(page.locator(".hx-buttons a")).toHaveCount(1);
  await expect(page.locator(".hx-buttons a")).toHaveAttribute("href", "https://instagram.com/sea");
  await expect(page.locator(".hx-links a")).toHaveAttribute("href", "mailto:me@sea.com");
  await expect(page.locator("#pagehero [data-edit]")).toHaveCount(0);
});
