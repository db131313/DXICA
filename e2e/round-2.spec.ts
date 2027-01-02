import { expect, test, type Page } from "@playwright/test";

const LAYOUTS_3D = ["Orbit", "Drum", "Helix", "Swell", "Tunnel", "Deck", "Galaxy", "Vortex", "Ribbon", "Knot", "Cube", "Gyro", "Bloom", "Dome", "Cascade", "Magnet", "Drift", "Gallery", "Arc", "Stack", "Saturn", "Heart", "Fountain", "Domino", "Burst"];

async function openResults(page: Page) {
  await page.goto("/");
  await page.getByPlaceholder("Anything or @handle").fill("ocean");
  await page.getByRole("button", { name: "Generate" }).click();
  await page.waitForURL(/\/edit\/[^/]+$/, { timeout: 20000 });
  await expect(page.locator(".tile").first()).toBeVisible({ timeout: 45000 });
  await expect(page.locator("#status")).not.toHaveText("Searching", { timeout: 45000 });
}

async function pick(page: Page, layout: string) {
  await page.locator("#layoutBtn").click();
  await page.locator("#menu").getByRole("menuitemradio", { name: layout, exact: true }).click();
  await page.locator("#layoutBtn").click();
  await page.waitForTimeout(900);
}

/** A point that is on a card right now. The scene moves, so ask just before using it. */
const cardPoint = (page: Page) =>
  page.evaluate(() => {
    for (let r = 0; r < 320; r += 12)
      for (let a = 0; a < 6.28; a += 0.4) {
        const x = innerWidth / 2 + Math.cos(a) * r * 1.3;
        const y = innerHeight / 2 + Math.sin(a) * r * 0.8;
        if (document.elementFromPoint(x, y)?.closest("a.front")) return { x, y };
      }
    return null;
  });

test("home shows the logo and one short line", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#hero svg")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Search anything. Make it your page.");
});

for (const part of [0, 1, 2]) test(`dragging a card moves every 3D layout and never opens the link, part ${part + 1}`, async ({ page, context }) => {
  await openResults(page);
  let tabs = 0;
  context.on("page", (tab) => {
    tabs += 1;
    void tab.close();
  });
  await page.evaluate(() => {
    const seen = ((window as unknown as { seen: string[] }).seen = []) as string[];
    for (const type of ["dragstart", "pointercancel"]) addEventListener(type, () => seen.push(type), true);
  });
  for (const layout of LAYOUTS_3D.filter((_, at) => at % 3 === part)) {
    await pick(page, layout);
    const at = await cardPoint(page);
    expect(at, `${layout} shows a card near the middle`).not.toBeNull();
    const spots = () => page.locator(".tile").evaluateAll((all) => all.map((el) => el.getBoundingClientRect().x));
    const before = await spots();
    await page.mouse.move(at!.x, at!.y);
    await page.mouse.down();
    await page.mouse.move(at!.x + 160, at!.y + 60, { steps: 10 });
    const after = await spots();
    await page.mouse.up();
    await page.waitForTimeout(200);
    expect(before.some((x, i) => Math.abs(x - after[i]!) > 10), `${layout} follows the drag`).toBe(true);
    expect(tabs, `${layout} opened a link while dragging`).toBe(0);
  }
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([]);
});

test("a plain click still opens the card's source", async ({ page, context }) => {
  await openResults(page);
  await pick(page, "Grid");
  const opened = context.waitForEvent("page");
  await page.locator("a.front").first().click();
  await (await opened).close();
});

test("bottom sections open one at a time, and the same button closes its own", async ({ page }) => {
  await openResults(page);
  const open = () => page.evaluate(() => ["menu", "backs", "panel"].filter((id) => document.getElementById(id)));
  for (const [button, section] of [["layout", "menu"], ["style", "panel"], ["background", "backs"], ["layout", "menu"]] as const) {
    await page.locator(`#${button}Btn`).click();
    expect(await open()).toEqual([section]);
  }
  await page.locator("#layoutBtn").click();
  expect(await open()).toEqual([]);
});

test("bottom sections can be switched on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openResults(page);
  await page.locator("#styleBtn").click();
  await page.locator("#backgroundBtn").click();
  await expect(page.locator("#panel")).toHaveCount(0);
  await expect(page.locator("#backs")).toBeVisible();
});

test("modals open and close, and a moving backdrop can be picked", async ({ page }) => {
  await openResults(page);
  await page.locator("#auto").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.locator("#backgroundBtn").click();
  await page.locator("#backs").getByRole("button", { name: "Lava" }).click();
  await expect(page.locator(".fx").first()).toBeVisible();
});

test("a published page keeps its layout and moving backdrop", async ({ page }) => {
  await openResults(page);
  await pick(page, "Cube");
  await page.locator("#backgroundBtn").click();
  await page.locator("#backs").getByRole("button", { name: "Lava" }).click();
  const handle = `fx${Date.now().toString(36)}`;
  await page.waitForTimeout(1500); // The design saves itself shortly after a change.
  await page.locator("#pub").click();
  await page.getByLabel("Email").fill(`${handle}@example.com`);
  await page.getByLabel("Password").fill("preview-pass-123");
  await page.getByLabel("Page name").fill(handle);
  await page.getByLabel("I have the right to publish this page").check();
  await page.getByRole("dialog").getByRole("button", { name: "Publish" }).click();
  await page.waitForURL(new RegExp(`/${handle}$`), { timeout: 20000 });
  await expect(page.locator('[data-fx="lava"]').first()).toBeVisible();
  await expect(page.locator(".tile").first()).toBeVisible();
  await expect(page.locator("#stage")).toHaveAttribute("style", /rotateX/);
});
