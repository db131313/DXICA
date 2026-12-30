import { describe, expect, it } from "vitest";
import { isAppHost, isPageHost, originForDomain } from "./hosts";

describe("app hosts", () => {
  it("serves the app on the configured APP_DOMAIN, with or without a port", () => {
    expect(isAppHost("app.example.com", "app.example.com")).toBe(true);
    expect(isAppHost("app.example.com:443", "app.example.com")).toBe(true);
    expect(isAppHost("localhost:3000")).toBe(true);
    expect(isAppHost("127.0.0.1:3000")).toBe(true);
  });

  it("serves a deployment host when APP_DOMAIN is still the localhost default", () => {
    expect(isAppHost("preview.example.com", "localhost:3000", "localhost:3000")).toBe(true);
    expect(isAppHost("preview.example.com:443", "", "localhost:3000")).toBe(true);
  });

  it("keeps published page hosts off the app", () => {
    expect(isAppHost("demo.localhost:3000", "localhost:3000")).toBe(false);
    expect(isAppHost("demo.localhost", "app.example.com")).toBe(false);
    expect(isAppHost("demo.pages.example.com", "localhost:3000", "pages.example.com")).toBe(false);
    expect(isPageHost("nobody.localhost")).toBe(true);
    expect(isAppHost("nobody.example.com", "app.example.com")).toBe(false);
  });

  it("builds the app origin from APP_DOMAIN", () => {
    expect(originForDomain("app.example.com")).toBe("https://app.example.com");
    expect(originForDomain("app.example.com:443")).toBe("https://app.example.com");
    expect(originForDomain("localhost:3000")).toBe("http://localhost:3000");
  });
});
