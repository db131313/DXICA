import { describe, expect, it } from "vitest";
import { renderCss } from "./css";
import { safeCssValue } from "./css-safe";
import { themeById } from "./themes";
import type { DesignDoc } from "./types";

describe("style escape", () => {
  it("keeps ordinary colors, fonts, and theme gradients", () => {
    expect(safeCssValue("#123456")).toBe("#123456");
    expect(safeCssValue("IBM Plex Mono")).toBe("IBM Plex Mono");
    expect(safeCssValue("linear-gradient(180deg,#ffffff,#c9d3f5)")).toBe("linear-gradient(180deg,#ffffff,#c9d3f5)");
  });

  it("drops a style value that would close the style element", () => {
    expect(safeCssValue('red</style><script>alert(1)</script>')).toBeNull();
    const design: DesignDoc = {
      themeId: "swiss",
      layout: "grid",
      page: { name: { base: { color: 'red</style><script>alert(1)</script>', fontFamily: "Inter" } } },
      types: {},
      blocks: {},
    };
    const css = renderCss(design, {});
    expect(css).not.toContain("</style>");
    expect(css).not.toContain("<script>");
    expect(css).toContain("font-family:Inter");
  });

  it("keeps the organic theme background image", () => {
    const theme = themeById("organic");
    const background = String(theme.slots["page.background"]?.base?.backgroundImage ?? "");
    expect(safeCssValue(background)).toBe(background);
    const css = renderCss(
      { themeId: "organic", layout: "list", page: {}, types: {}, blocks: {} },
      theme.slots,
      "[data-page-root]",
      "organic",
    );
    expect(css).toContain("data:image/svg+xml");
  });
});
