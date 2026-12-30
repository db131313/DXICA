import { expect, test, type Page } from "@playwright/test";

async function searchFor(page: Page, query: string) {
  const box = page.getByPlaceholder("Anything or @handle");
  await box.fill(query);
  await page.getByRole("button", { name: "Generate" }).click();
  await page.waitForURL(/\/edit\/[^/]+$/, { timeout: 20000 });
}

async function waitForResults(page: Page) {
  await expect(page.locator(".tile").first()).toBeVisible({ timeout: 45000 });
  await expect(page.locator("#status")).not.toHaveText("Searching", { timeout: 45000 });
}

test.describe("home and search flow", () => {
  test("home stays empty, search opens an edit URL, refresh returns home", async ({ page }) => {
    await page.goto("/");
    const box = page.getByPlaceholder("Anything or @handle");
    await expect(box).toHaveValue("");
    await expect(box).toBeFocused();
    await expect(page.locator(".tile")).toHaveCount(0);
    await expect(page.locator("#continue")).toHaveCount(0);

    let searches = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().includes("/api/search")) searches += 1;
    });

    await searchFor(page, "ocean");
    await waitForResults(page);
    const editUrl = page.url();
    expect(editUrl).toMatch(/\/edit\/[^/]+$/);
    await expect(box).toHaveValue("ocean");
    await expect(page.getByRole("button", { name: "DXICA" })).toBeVisible();

    const searchesBeforeReload = searches;
    await page.reload();
    await expect(page).toHaveURL("/");
    await expect(box).toHaveValue("");
    await expect(box).toBeFocused();
    await expect(page.locator(".tile")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Continue: ocean" })).toBeVisible();
    expect(searches).toBe(searchesBeforeReload);

    await page.getByRole("link", { name: "Continue: ocean" }).click();
    await expect(page).toHaveURL(editUrl);
    await expect(box).toHaveValue("ocean");
    await waitForResults(page);
    expect(searches).toBe(searchesBeforeReload);
  });

  test("logo returns home, a new search replaces results, Back and Forward work", async ({ page }) => {
    await page.goto("/");
    await searchFor(page, "ocean");
    await waitForResults(page);
    const firstUrl = page.url();

    await page.getByRole("button", { name: "DXICA" }).click();
    await expect(page).toHaveURL("/");
    const box = page.getByPlaceholder("Anything or @handle");
    await expect(box).toHaveValue("");
    await expect(page.locator(".tile")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Continue: ocean" })).toBeVisible();

    await searchFor(page, "lisbon food");
    await waitForResults(page);
    await expect(box).toHaveValue("lisbon food");
    await expect(page.locator("#status")).toContainText("results");

    await page.goBack();
    await expect(page).toHaveURL("/");
    await expect(box).toHaveValue("");
    await expect(page.locator(".tile")).toHaveCount(0);

    await page.goForward();
    await expect(page).toHaveURL(/\/edit\/[^/]+$/);
    await expect(box).toHaveValue("lisbon food");
    await waitForResults(page);
    expect(firstUrl).toMatch(/\/edit\/[^/]+$/);
  });

  test("a new search on the results page replaces the old results", async ({ page }) => {
    await page.goto("/");
    await searchFor(page, "ocean");
    await waitForResults(page);
    const editUrl = page.url();

    const box = page.getByPlaceholder("Anything or @handle");
    await box.fill("lisbon food");
    await page.getByRole("button", { name: "Generate" }).click();
    await expect(page).toHaveURL(editUrl);
    await expect(box).toHaveValue("lisbon food");
    await expect(page.locator("#status")).toHaveText(/Searching|results/, { timeout: 10000 });
    await waitForResults(page);
    await expect(box).toHaveValue("lisbon food");
  });

  test("typing while the saved draft is still loading keeps the typed text", async ({ page }) => {
    await page.goto("/");
    await searchFor(page, "ocean");
    await waitForResults(page);

    await page.route("**/api/draft", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await page.goto("/");
    const box = page.getByPlaceholder("Anything or @handle");
    await box.click();
    await box.pressSequentially("reef", { delay: 20 });
    await expect(box).toHaveValue("reef");
    await expect(page.getByRole("link", { name: "Continue: ocean" })).toBeVisible({ timeout: 10000 });
    await expect(box).toHaveValue("reef");
    await expect(page.locator(".tile")).toHaveCount(0);
    await expect(page).toHaveURL("/");
  });

  test("the search box stays editable while results load and in a 3D layout", async ({ page }) => {
    await page.goto("/");
    const box = page.getByPlaceholder("Anything or @handle");
    await box.fill("ocean");
    await page.getByRole("button", { name: "Generate" }).click();
    await page.waitForURL(/\/edit\/[^/]+$/, { timeout: 20000 });
    await box.click();
    await box.fill("");
    await box.pressSequentially("mountains", { delay: 15 });
    await expect(box).toHaveValue("mountains");
    await waitForResults(page);
    await expect(box).toHaveValue("mountains");

    await page.getByRole("button", { name: "Layout" }).click();
    await page.getByRole("menuitemradio", { name: "Orbit" }).click();
    await box.click();
    await box.fill("coral");
    await expect(box).toHaveValue("coral");
    await expect(box).toBeEditable();
  });
});
