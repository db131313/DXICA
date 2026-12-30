import { describe, expect, it } from "vitest";
import { safeHref, safeImageSrc } from "./safe-url";

describe("link schemes", () => {
  it("keeps http links and drops script and data links", () => {
    expect(safeHref("https://example.com/post")).toBe("https://example.com/post");
    expect(safeHref("/api/uploads/file.png")).toBe("/api/uploads/file.png");
    expect(safeHref("javascript:alert(1)")).toBe("#");
    expect(safeHref("data:text/html,hi")).toBe("#");
    expect(safeHref("vbscript:msgbox(1)")).toBe("#");
  });

  it("keeps local and http images and drops script sources", () => {
    expect(safeImageSrc("/api/uploads/file.png")).toBe("/api/uploads/file.png");
    expect(safeImageSrc("https://cdn.example/a.png")).toBe("https://cdn.example/a.png");
    expect(safeImageSrc("javascript:alert(1)")).toBeUndefined();
  });
});
