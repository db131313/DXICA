import { describe, expect, it } from "vitest";
import { isAppHost, originForDomain } from "./hosts";

describe("app hosts", () => {
  it("serves the app on the configured APP_DOMAIN, with or without a port", () => {
    expect(isAppHost("app.example.com", "app.example.com")).toBe(true);
    expect(isAppHost("app.example.com:443", "app.example.com")).toBe(true);
    expect(isAppHost("pages.example.com:3000", "pages.example.com:3000")).toBe(true);
    expect(isAppHost("localhost:3000")).toBe(true);
    expect(isAppHost("127.0.0.1:3000")).toBe(true);
  });

  it("keeps published page hosts and unknown hosts off the app", () => {
    expect(isAppHost("demo.localhost:3000", "app.example.com")).toBe(false);
    expect(isAppHost("demo.localhost", "localhost:3000")).toBe(false);
    expect(isAppHost("nobody.example.com", "app.example.com")).toBe(false);
  });

  it("builds the app origin from APP_DOMAIN", () => {
    expect(originForDomain("app.example.com")).toBe("https://app.example.com");
    expect(originForDomain("app.example.com:443")).toBe("https://app.example.com");
    expect(originForDomain("localhost:3000")).toBe("http://localhost:3000");
  });
});
