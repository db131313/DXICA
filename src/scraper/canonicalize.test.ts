import { describe, expect, it } from "vitest";
import { canonicalizeUrl } from "./canonicalize";

describe("canonicalizeUrl", () => {
  it("strips tracking parameters", () => {
    expect(canonicalizeUrl("https://Example.com/a?utm_source=x&id=2&fbclid=abc")).toBe("https://example.com/a?id=2");
  });
});
