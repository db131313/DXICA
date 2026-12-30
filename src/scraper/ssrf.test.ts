import { describe, expect, it } from "vitest";
import { fetchJson, resolvePublicIp } from "./fetcher";
import { assertPublicHttpUrl, isBlockedIp } from "./ssrf";

describe("ssrf", () => {
  it("blocks private and metadata addresses", () => {
    expect(isBlockedIp("127.0.0.1")).toBe(true);
    expect(isBlockedIp("10.0.0.4")).toBe(true);
    expect(isBlockedIp("192.168.1.9")).toBe(true);
    expect(isBlockedIp("172.16.0.2")).toBe(true);
    expect(isBlockedIp("169.254.169.254")).toBe(true);
    expect(isBlockedIp("8.8.8.8")).toBe(false);
  });

  it("rejects non-http schemes and local hosts", () => {
    expect(() => assertPublicHttpUrl("file:///etc/passwd")).toThrow();
    expect(() => assertPublicHttpUrl("http://localhost/admin")).toThrow();
    expect(() => assertPublicHttpUrl("http://127.0.0.1/")).toThrow();
    expect(assertPublicHttpUrl("https://example.com/path").hostname).toBe("example.com");
  });

  it("rejects JSON fetches to local addresses before connecting", async () => {
    await expect(fetchJson("http://127.0.0.1/api", AbortSignal.timeout(1000))).rejects.toThrow(/not allowed/);
  });

  it("rejects a hostname that resolves to a private address", async () => {
    await expect(resolvePublicIp("localhost")).rejects.toThrow(/not allowed/);
  });
});
