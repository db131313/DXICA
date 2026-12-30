import { expect, test } from "@playwright/test";

test("start to styled page without signup", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("Your name, brand or anything").fill("Ada Lovelace");
  await page.getByRole("button", { name: "Generate" }).click();
  await expect(page.getByRole("button", { name: "Publish" })).toBeVisible({ timeout: 15000 });
  await expect(page.getByRole("heading", { name: /Lovelace/i }).first()).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("LATEST")).toHaveCount(0);
  await expect(page.getByText(/Found \d+ results/)).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "e2e/screens/editor-1440.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "e2e/screens/editor-390.png" });
  await page.reload();
  await expect(page.getByRole("button", { name: "Publish" })).toBeVisible();
});

test("start screen screenshots", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.getByPlaceholder("Your name, brand or anything").waitFor();
  const issueText = async () =>
    page.evaluate(() => {
      const root = document.querySelector("nextjs-portal")?.shadowRoot;
      if (!root) return "";
      const walk = (node: Node): string => {
        let text = "";
        for (const child of node.childNodes) {
          if (child.nodeType === Node.TEXT_NODE) text += child.textContent ?? "";
          else if (child instanceof Element && child.tagName !== "STYLE") text += walk(child);
        }
        return text;
      };
      return walk(root);
    });
  expect(await issueText()).not.toMatch(/hydration|Console Error|1 Issue/i);
  await page.screenshot({ path: "e2e/screens/start-1440.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await issueText()).not.toMatch(/hydration|Console Error|1 Issue/i);
  await page.screenshot({ path: "e2e/screens/start-390.png" });
});

test("demo published page", async ({ page }) => {
  await page.goto("http://demo.localhost:3000", { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { name: "Demo Studio", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Made with DXICA" })).toHaveAttribute("href", "http://localhost:3000");
  await expect(page.getByText("LATEST")).toHaveCount(0);
  const issueText = await page.evaluate(() => {
    const root = document.querySelector("nextjs-portal")?.shadowRoot;
    if (!root) return "";
    const walk = (node: Node): string => {
      let text = "";
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) text += child.textContent ?? "";
        else if (child instanceof Element && child.tagName !== "STYLE") text += walk(child);
      }
      return text;
    };
    return walk(root);
  });
  expect(issueText).not.toMatch(/hydration|Console Error|1 Issue/i);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: "e2e/screens/demo-1440.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "e2e/screens/demo-390.png" });
});
