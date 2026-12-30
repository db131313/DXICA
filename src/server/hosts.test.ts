import { describe, expect, it } from "vitest";
import { isAppHost, originForDomain } from "./hosts";

describe("app hosts", () => {
  it("serves the app on the configured APP_DOMAIN, with or without a port", () => {
    expect(isAppHost("app.example.com", "app.example.com")).toBe(true);
    expect(isAppHost("localhost:3000")).toBe(true);
  });

  it("treats a custom domain as a page host", () => {
    expect(isAppHost("hello.example", "app.example.com")).toBe(false);
  });

  it("builds the app origin from APP_DOMAIN", () => {
    expect(originForDomain("app.example.com")).toBe("https://app.example.com");
    expect(originForDomain("localhost:3000")).toBe("http://localhost:3000");
  });
});
