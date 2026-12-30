import { isIP } from "node:net";

const BLOCKED_HOSTS = new Set(["localhost", "metadata.google.internal", "metadata"]);

function mappedIpv4(ip: string): string | null {
  const dotted = ip.match(/(?:^|:)ffff:(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) return dotted[1] ?? null;
  const hex = ip.match(/(?:^|:)ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (!hex) return null;
  const high = Number.parseInt(hex[1] ?? "", 16);
  const low = Number.parseInt(hex[2] ?? "", 16);
  if (!Number.isFinite(high) || !Number.isFinite(low)) return null;
  return `${(high >> 8) & 255}.${high & 255}.${(low >> 8) & 255}.${low & 255}`;
}

function isUnspecifiedOrLoopback(ip: string): boolean {
  if (ip === "::" || ip === "::1") return true;
  const parts = ip.split(":");
  if (parts.length < 3) return false;
  const normalized = parts.map((part) => part.replace(/^0+/, "") || "0");
  return normalized.every((part) => part === "0") || (normalized.slice(0, -1).every((part) => part === "0") && normalized.at(-1) === "1");
}

export function isBlockedIp(ip: string): boolean {
  const raw = ip.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  const mapped = mappedIpv4(raw);
  const value = mapped ?? raw;
  if (isUnspecifiedOrLoopback(raw) || value === "0.0.0.0") return true;
  if (value.startsWith("127.")) return true;
  if (value.startsWith("10.")) return true;
  if (value.startsWith("192.168.")) return true;
  if (value.startsWith("169.254.")) return true;
  if (value.startsWith("0.")) return true;
  const match = value.match(/^172\.(\d+)\./);
  if (match) {
    const second = Number(match[1]);
    if (second >= 16 && second <= 31) return true;
  }
  if (value.startsWith("fc") || value.startsWith("fd") || value.startsWith("fe80")) return true;
  if (value === "255.255.255.255") return true;
  return false;
}

export function assertPublicHttpUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("URL is not valid.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http and https URLs can be fetched.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (BLOCKED_HOSTS.has(host) || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("That host is not allowed.");
  }
  if (isIP(host) && isBlockedIp(host)) {
    throw new Error("That address is not allowed.");
  }
  return url;
}
