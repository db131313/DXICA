import { expect, test } from "@playwright/test";

test("start screen", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByPlaceholder("Anything or @handle")).toBeVisible();
  await expect(page.getByPlaceholder("Anything or @handle")).toHaveValue("");
  await expect(page.getByRole("button", { name: "Generate" })).toBeVisible();
  await expect(page.locator(".tile")).toHaveCount(0);
});
