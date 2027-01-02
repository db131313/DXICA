import { expect, test, type Page } from "@playwright/test";

async function openResults(page: Page, layout = "Grid") {
  await page.goto("/");
  await page.getByPlaceholder("Anything or @handle").fill("ocean");
  await page.getByRole("button", { name: "Generate" }).click();
  await page.waitForURL(/\/edit\/[^/]+$/, { timeout: 20000 });
  await expect(page.locator("#status")).toHaveText(/^\d+ results/, { timeout: 60000 });
  await expect(page.locator(".tile").nth(5)).toBeVisible();
  // The count can appear while later sources are still arriving and reordering the page.
  await expect.poll(async () => {
    const id = page.url().split("/").pop();
    const res = await page.request.get(`/api/pages/${id}`);
    if (!res.ok()) return "missing";
    return ((await res.json()) as { page?: { searchStatus?: string } }).page?.searchStatus ?? "missing";
  }, { timeout: 60000 }).not.toBe("running");
  await expect(page.locator(".tile").nth(5)).toBeVisible();
  await pick(page, layout);
}

async function pick(page: Page, layout: string) {
  await page.locator("#layoutBtn").click();
  await page.locator("#menu").getByRole("menuitemradio", { name: layout, exact: true }).click();
  await page.locator("#layoutBtn").click();
  await page.waitForTimeout(1200);
}

/** Card ids in the order they are seen on a flat page. */
const order = (page: Page) =>
  page.locator(".tile").evaluateAll((all) =>
    all.map((el) => ({ id: (el as HTMLElement).dataset.id!, box: el.getBoundingClientRect() })).sort((a, b) => Math.round(a.box.y - b.box.y) || a.box.x - b.box.x).map((row) => row.id),
  );
const centre = async (page: Page, id: string) => {
  const box = (await page.locator(`.tile[data-id="${id}"]`).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const saved = (page: Page) => page.waitForResponse((res) => res.request().method() === "PATCH" && res.ok());

test("the toolbar deletes a card, Undo brings it back, and a deletion is saved", async ({ page }) => {
  await openResults(page);
  const [first] = await order(page);
  const card = page.locator(`.tile[data-id="${first}"]`);
  const at = await centre(page, first!);
  await page.mouse.move(at.x, at.y);
  await page.locator("#tools").getByRole("button", { name: "Delete card" }).click();
  await expect(card).toHaveCount(0);
  await page.locator("#toast").getByRole("button", { name: "Undo" }).click();
  await expect(card).toBeVisible();
  // Until the card is back in its place, another one is under the pointer.
  await expect.poll(async () => Math.hypot((await centre(page, first!)).x - at.x, (await centre(page, first!)).y - at.y), { timeout: 15000 }).toBeLessThan(2);
  await page.mouse.move(at.x + 3, at.y);
  // The save for Undo can still be on its way, so wait for the one that holds the deletion.
  const gone = page.waitForResponse((res) => {
    if (res.request().method() !== "PATCH" || !res.ok()) return false;
    const sent = res.request().postDataJSON() as { cards?: { id: string; trashed: boolean }[] };
    return Boolean(sent.cards?.some((row) => row.id === first && row.trashed));
  });
  await page.locator("#tools").getByRole("button", { name: "Delete card" }).click();
  await gone;
  const other = await page.context().newPage();
  await other.goto(page.url());
  await expect(other.locator(".tile").first()).toBeVisible();
  await expect(other.locator(`.tile[data-id="${first}"]`)).toHaveCount(0);
});

test("dragging a card on a flat page moves it, keeps the new order and never opens the link", async ({ page, context }) => {
  await openResults(page);
  let tabs = 0;
  context.on("page", () => (tabs += 1));
  const before = await order(page);
  const from = await centre(page, before[0]!);
  const to = await centre(page, before[3]!);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await expect(page.locator("#ghost")).toBeVisible();
  await page.waitForTimeout(150);
  await page.mouse.move(to.x + 8, to.y + 4, { steps: 2 });
  const save = saved(page);
  await page.mouse.up();
  await save;
  await page.waitForTimeout(900);
  const after = await order(page);
  expect(after.indexOf(before[0]!)).toBe(3);
  expect(after.slice(0, 3)).toEqual(before.slice(1, 4));
  expect(tabs).toBe(0);
});

test("Escape puts a dragged card back", async ({ page }) => {
  await openResults(page);
  const before = await order(page);
  const from = await centre(page, before[0]!);
  const to = await centre(page, before[2]!);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.waitForTimeout(900);
  expect(await order(page)).toEqual(before);
});

test("in a 3D layout the move button swaps two cards", async ({ page }) => {
  await openResults(page, "Drum");
  // The scene turns until the pointer is on the toolbar, so look for the other card only then.
  const spots = () => page.evaluate(() => {
    const out: { id: string; x: number; y: number }[] = [];
    const y = innerHeight / 2;
    for (let x = innerWidth * 0.3; x < innerWidth * 0.7; x += 10) {
      const at = (dx: number) => document.elementFromPoint(x + dx, y)?.closest<HTMLElement>(".tile")?.dataset.id;
      const id = at(0);
      if (id && at(-20) === id && at(20) === id && !out.some((row) => row.id === id)) out.push({ id, x, y });
    }
    return out;
  });
  const a = (await spots())[0]!;
  await page.mouse.move(a.x, a.y);
  const grip = page.locator("#tools [data-grip]");
  await expect(grip).toBeVisible();
  const spot = (await grip.boundingBox())!;
  await page.mouse.move(spot.x + 16, spot.y + 16);
  await page.waitForTimeout(300);
  const ids = () => page.evaluate(async () => {
    const res = await fetch(`/api/pages/${location.pathname.split("/").pop()}`);
    return ((await res.json()) as { items: { id: string }[] }).items.map((row) => row.id);
  });
  const before = await ids();
  const b = (await spots()).at(-1)!;
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 10 });
  const target = await page.locator(".tile.target").getAttribute("data-id");
  const moved = await page.locator(".tile.lifted").getAttribute("data-id");
  const save = saved(page);
  await page.mouse.up();
  await save;
  const after = await ids();
  expect(after.indexOf(moved!)).toBe(before.indexOf(target!));
  expect(after.indexOf(target!)).toBe(before.indexOf(moved!));
});

test("site icons can be turned off, and a click can show a preview first", async ({ page, context }) => {
  await openResults(page);
  await expect(page.locator(".fav").first()).toBeVisible();
  await page.locator("#styleBtn").click();
  await page.locator("#panel").getByText("Site icon").locator("..").getByRole("button", { name: "Off" }).click();
  await expect(page.locator(".fav")).toHaveCount(0);
  await page.locator("#panel").getByRole("button", { name: "Preview" }).click();
  await page.locator("#styleBtn").click();
  await page.locator("a.front").nth(1).click();
  const look = page.locator("dialog.looking");
  await expect(look).toBeVisible();
  const place = await look.locator(".look-step span").innerText();
  await page.keyboard.press("ArrowRight");
  // Neighbouring cards can share a title, so the step count is what shows the preview moved.
  await expect(look.locator(".look-step span")).not.toHaveText(place);
  const opened = context.waitForEvent("page");
  await look.getByRole("link", { name: /^Open/ }).click();
  await (await opened).close();
  await page.keyboard.press("Escape");
  await expect(look).toBeHidden();
});

test("on a phone, holding a card shows the toolbar and a swipe does not move cards", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, ignoreHTTPSErrors: true });
  const page = await context.newPage();
  await openResults(page);
  const before = await order(page);
  const at = await centre(page, before[2]!);
  const touch = await context.newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) => touch.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await send("touchStart", at.x, at.y);
  for (let i = 1; i < 8; i++) await send("touchMove", at.x, at.y - i * 20);
  await send("touchEnd");
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(40);
  expect(await order(page)).toEqual(before);
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(300);
  await send("touchStart", at.x, at.y);
  await page.waitForTimeout(500);
  await send("touchEnd");
  await expect(page.locator("#tools")).toBeVisible();
  expect(context.pages()).toHaveLength(1);
  const to = await centre(page, before[4]!);
  await send("touchStart", at.x, at.y);
  await page.waitForTimeout(500);
  for (let i = 1; i <= 10; i++) {
    await send("touchMove", at.x + ((to.x - at.x) * i) / 10, at.y + ((to.y - at.y) * i) / 10);
    await page.waitForTimeout(30);
  }
  await send("touchEnd");
  await page.waitForTimeout(900);
  expect((await order(page)).indexOf(before[2]!)).toBe(4);
  await context.close();
});

test("a paid page picks how often to update, and its new cards can be kept or deleted", async ({ page }) => {
  await openResults(page);
  const edit = page.url();
  await page.locator("#auto").click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Every 2 weeks" }).click();
  await sheet.getByRole("button", { name: "Upgrade" }).click();
  const handle = `up${Date.now().toString(36)}`;
  await page.getByLabel("Email").fill(`${handle}@example.com`);
  await page.getByLabel("Password").fill("preview-pass-123");
  await page.getByLabel("Page name").fill(handle);
  await page.getByLabel("I have the right to publish this page").check();
  await sheet.getByRole("button", { name: "Publish" }).click();
  await page.waitForURL(/\/settings\?upgraded=1$/, { timeout: 20000 });
  await page.goto(edit);
  await expect(page.locator("#auto")).toHaveText("Updates every 2 weeks");
  await page.locator("#auto").click();
  await expect(sheet.getByText(/^Next update: /)).toBeVisible();
  await sheet.getByRole("button", { name: "Check for new cards now" }).click();
  await expect(page.locator("#status")).toHaveText(/new card|Nothing new/, { timeout: 70000 });
  const pill = page.locator("#fresh");
  if (!(await pill.isVisible())) return; // The live sources had nothing newer.
  await pill.click();
  const count = await sheet.locator(".picks button").count();
  const tiles = await page.locator(".tile").count();
  await sheet.locator(".picks button").first().click();
  await sheet.locator(".cta").click();
  await expect(pill).toHaveCount(0);
  await expect(page.locator(".tile")).toHaveCount(tiles - 1);
  expect(count).toBeGreaterThan(0);
});
