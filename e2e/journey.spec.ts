import { expect, test } from "@playwright/test";

test("start to styled page without signup", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("Your name, brand or anything").fill("Ada Lovelace");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.getByRole("button", { name: "Publish" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/Found|Searching|Sample data|note|Lovelace/i).first()).toBeVisible({ timeout: 15000 });
  await page.screenshot({ path: "e2e/screens/editor-1440.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "e2e/screens/editor-390.png", fullPage: true });
  await page.reload();
  await expect(page.getByRole("button", { name: "Publish" })).toBeVisible();
});

test("start screen screenshots", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.screenshot({ path: "e2e/screens/start-1440.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "e2e/screens/start-390.png" });
});

test("demo published page", async ({ page }) => {
  await page.goto("http://demo.localhost:3000");
  await expect(page.getByRole("heading", { name: "Demo Studio", exact: true })).toBeVisible();
  await page.screenshot({ path: "e2e/screens/demo-1440.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "e2e/screens/demo-390.png", fullPage: true });
});
