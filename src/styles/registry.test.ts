import { describe, expect, it } from "vitest";
import { renderCss } from "./css";
import { allSelectableSlots, blockRegistry } from "./registry";
import { sanitizeCustomCss } from "./sanitize";
import { THEMES } from "./themes";
import type { DesignDoc } from "./types";

describe("style registry", () => {
  it("can change every slot and see it in CSS", () => {
    const design: DesignDoc = { themeId: "swiss", layout: "grid", page: {}, types: {}, blocks: { card1: {} } };
    for (const row of allSelectableSlots()) {
      if (row.owner === "page") {
        design.page[row.slot] = { base: { color: "#123456", outline: "2px solid #123456" } };
      } else {
        design.types[row.owner] = design.types[row.owner] ?? {};
        design.types[row.owner]![row.slot] = { base: { color: "#123456", outline: "2px solid #123456" } };
        design.blocks.card1![row.slot] = { base: { letterSpacing: "0.2em" } };
      }
    }
    const css = renderCss(design, {});
    for (const row of allSelectableSlots()) {
      if (row.owner === "page") {
        expect(css).toContain(`[data-page-slot="${row.slot}"]`);
        expect(css).toMatch(new RegExp(`\\[data-page-slot="${row.slot}"\\]\\{[^}]*color:#123456`));
      } else {
        expect(css).toContain(`[data-block-type="${row.owner}"] [data-slot="${row.slot}"]`);
        expect(css).toMatch(new RegExp(`\\[data-block-type="${row.owner}"\\] \\[data-slot="${row.slot}"\\]\\{[^}]*color:#123456`));
      }
    }
    expect(Object.keys(blockRegistry)).toHaveLength(13);
  });

  it("ships 12 distinct themes", () => {
    expect(THEMES).toHaveLength(12);
    const layouts = new Set(THEMES.map((theme) => theme.layout));
    const fonts = new Set(THEMES.map((theme) => theme.fonts[0]));
    expect(layouts.size).toBeGreaterThan(4);
    expect(fonts.size).toBeGreaterThan(8);
  });
});

describe("custom css", () => {
  it("scopes rules and strips imports and remote urls", () => {
    const css = sanitizeCustomCss("@import url('https://evil.test/x.css'); .title { color: red; background: url(https://evil.test/a.png); }");
    expect(css).not.toContain("@import");
    expect(css).not.toContain("https://evil.test/a.png");
    expect(css).toContain("[data-page-root] .title");
  });
});
