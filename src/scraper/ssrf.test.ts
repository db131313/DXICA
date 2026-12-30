import { describe, expect, it } from "vitest";
import { fetchJson, fetchPublic, resolvePublicIp } from "./fetcher";
import { assertPublicHttpUrl, isBlockedIp } from "./ssrf";

describe("ssrf", () => {
  it("blocks private and metadata addresses", () => {
    expect(isBlockedIp("127.0.0.1")).toBe(true);
    expect(isBlockedIp("10.0.0.4")).toBe(true);
    expect(isBlockedIp("192.168.1.9")).toBe(true);
    expect(isBlockedIp("172.16.0.2")).toBe(true);
    expect(isBlockedIp("169.254.169.254")).toBe(true);
    expect(isBlockedIp("8.8.8.8")).toBe(false);
    expect(isBlockedIp("::")).toBe(true);
    expect(isBlockedIp("::ffff:127.0.0.1")).toBe(true);
    expect(isBlockedIp("::ffff:169.254.169.254")).toBe(true);
    expect(isBlockedIp("::ffff:7f00:1")).toBe(true);
    expect(isBlockedIp("0:0:0:0:0:ffff:127.0.0.1")).toBe(true);
    expect(isBlockedIp("::127.0.0.1")).toBe(true);
    expect(isBlockedIp("::ffff:0:127.0.0.1")).toBe(true);
    expect(isBlockedIp("64:ff9b::7f00:1")).toBe(true);
    expect(isBlockedIp("64:ff9b::a9fe:a9fe")).toBe(true);
    expect(isBlockedIp("ff02::1")).toBe(true);
    expect(isBlockedIp("::ffff:8.8.8.8")).toBe(false);
    expect(isBlockedIp("64:ff9b::808:808")).toBe(false);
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

  it("rejects mapped and unspecified addresses before an image fetch connects", async () => {
    expect(() => assertPublicHttpUrl("http://[::]/")).toThrow(/not allowed/);
    expect(() => assertPublicHttpUrl("http://[::ffff:127.0.0.1]/image.png")).toThrow(/not allowed/);
    await expect(fetchPublic("http://[::ffff:169.254.169.254]/latest", AbortSignal.timeout(1000))).rejects.toThrow(/not allowed/);
    expect(() => assertPublicHttpUrl("http://[64:ff9b::7f00:1]/image.png")).toThrow(/not allowed/);
    await expect(fetchPublic("http://[::ffff:0:127.0.0.1]/image.png", AbortSignal.timeout(1000))).rejects.toThrow(/not allowed/);
  });
});
