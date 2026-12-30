import { describe, expect, it } from "vitest";
import { isAppHost, PUBLIC_APP_HOST } from "./hosts";

describe("app hosts", () => {
  it("serves the app on localhost and the public app host", () => {
    expect(isAppHost("localhost:3000")).toBe(true);
    expect(isAppHost("127.0.0.1:3000")).toBe(true);
    expect(isAppHost(`${PUBLIC_APP_HOST}:3000`)).toBe(true);
    expect(isAppHost(PUBLIC_APP_HOST)).toBe(true);
  });

  it("keeps published page hosts off the app", () => {
    expect(isAppHost("demo.localhost:3000")).toBe(false);
    expect(isAppHost("demo.localhost")).toBe(false);
    expect(isAppHost("pages.example.com")).toBe(false);
  });
});
