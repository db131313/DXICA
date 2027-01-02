import { expect, test, type Page } from "@playwright/test";

const form = (page: Page) => page.locator("#accounts");
/** The count on screen moves while a search runs, so ask the server whether it has ended. */
async function done(page: Page) {
  const id = new URL(page.url()).pathname.split("/").pop();
  await expect.poll(async () => ((await (await page.request.get(`/api/pages/${id}`)).json()) as { page: { searchStatus: string } }).page.searchStatus, { timeout: 60000 }).not.toBe("running");
  await page.waitForTimeout(900); // The page reads and saves the last results.
}
const hosts = (page: Page) => page.locator(".tile .front").evaluateAll((all) => all.map((el) => new URL((el as HTMLAnchorElement).href).hostname.replace(/^www\./, "")));

test("a page can start from accounts, and mistakes are caught before anything is looked up", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Use my accounts" }).click();
  await expect(form(page).getByRole("button", { name: "Make my page" })).toBeDisabled();
  await form(page).getByLabel("Instagram").fill("https://www.youtube.com/@NASA");
  await form(page).getByLabel("YouTube").fill("https://www.youtube.com/@NASA");
  await form(page).getByRole("button", { name: "Make my page" }).click();
  await expect(form(page)).toContainText("That is a YouTube address.");
  await form(page).getByLabel("Instagram").fill("@nasa");
  await form(page).getByLabel("YouTube").fill("");
  await form(page).getByRole("button", { name: "More networks" }).click();
  await form(page).getByLabel("Bluesky").fill("@bsky.app");
  await form(page).getByRole("button", { name: "Make my page" }).click();
  await page.waitForURL(/\/edit\/[^/]+$/, { timeout: 20000 });
  await done(page);
  await expect(page.locator(".tile").nth(3)).toBeVisible();
  expect(new Set(await hosts(page))).toEqual(new Set(["bsky.app", "instagram.com"]));
  // Instagram does not let other sites read posts, so there is one card and it opens the profile.
  await expect(page.locator('.front[href="https://www.instagram.com/nasa/"]')).toHaveCount(1);

  // One post can be added by its link, and a preview shows it in Instagram's own player.
  await page.route("https://www.instagram.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<p>player</p>" }));
  await page.getByRole("button", { name: /^Your accounts/ }).click();
  await form(page).getByRole("button", { name: "Add one post by its link" }).click();
  await page.getByLabel("Link", { exact: true }).fill("https://www.instagram.com/p/ABC123/");
  await page.getByRole("button", { name: "Add card" }).click();
  const post = page.locator('.front[href="https://www.instagram.com/p/ABC123/"]');
  await expect(post).toContainText("Instagram post");
  await page.locator("#layoutBtn").click();
  await page.locator("#menu").getByRole("menuitemradio", { name: "Grid", exact: true }).click();
  await page.locator("#layoutBtn").click();
  await page.locator("#styleBtn").click();
  await page.locator("#panel").getByRole("button", { name: "Preview" }).click();
  await page.locator("#styleBtn").click();
  await page.waitForTimeout(1200);
  await post.scrollIntoViewIfNeeded();
  await post.click();
  await expect(page.locator("dialog.looking iframe")).toHaveAttribute("src", "https://www.instagram.com/p/ABC123/embed/");
  await expect(page.frameLocator("dialog.looking iframe").getByText("player")).toBeVisible(); // Our own page rules let it load.
});

test("accounts join a search, are still there later, and leave with their cards", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("Anything or @handle").fill("ocean");
  await page.getByRole("button", { name: "Generate" }).click();
  await page.waitForURL(/\/edit\/[^/]+$/, { timeout: 20000 });
  await done(page);
  const before = (await hosts(page)).filter((host) => host !== "bsky.app").length;

  await page.getByRole("button", { name: /^Your accounts/ }).click();
  await form(page).getByRole("button", { name: "More networks" }).click();
  await form(page).getByLabel("Bluesky").fill("@bsky.app");
  await form(page).getByRole("button", { name: "Save" }).click();
  await expect(form(page)).toBeHidden();
  await expect.poll(async () => (await hosts(page)).includes("bsky.app"), { timeout: 30000 }).toBe(true);
  expect((await hosts(page)).filter((host) => host !== "bsky.app").length).toBe(before);
  await done(page);

  const later = await page.context().newPage(); // A refresh goes home, so the page is opened again instead.
  await later.goto(page.url());
  await later.getByRole("button", { name: "Your accounts, 1 added" }).click();
  await expect(form(later).getByLabel("Bluesky")).toHaveValue("@bsky.app");
  await form(later).getByLabel("Bluesky").fill("");
  await form(later).getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await hosts(later)).includes("bsky.app")).toBe(false);
  expect((await hosts(later)).length).toBe(before);
});
