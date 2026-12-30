import { isIP } from "node:net";

const BLOCKED_HOSTS = new Set(["localhost", "metadata.google.internal", "metadata"]);

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const bytes = parts.map((part) => Number(part));
  if (bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255)) return null;
  return bytes;
}

function expandIpv6(ip: string): number[] | null {
  let value = ip.toLowerCase();
  const dotted = value.match(/^(.*:)(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (dotted) {
    const bytes = parseIpv4(dotted[2] ?? "");
    if (!bytes) return null;
    value = `${dotted[1]}${((bytes[0]! << 8) | bytes[1]!).toString(16)}:${((bytes[2]! << 8) | bytes[3]!).toString(16)}`;
  }
  if (value.includes(":::")) return null;
  const halves = value.split("::");
  if (halves.length > 2) return null;
  const parse = (chunk: string) => (chunk === "" ? [] : chunk.split(":").map((part) => Number.parseInt(part, 16)));
  const left = parse(halves[0] ?? "");
  const right = halves.length === 2 ? parse(halves[1] ?? "") : [];
  if ([...left, ...right].some((part) => !Number.isInteger(part) || part < 0 || part > 0xffff)) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const fill = 8 - left.length - right.length;
  if (fill < 0) return null;
  return [...left, ...Array<number>(fill).fill(0), ...right];
}

function ipv4FromHextets(hextets: number[]): string {
  return `${hextets[6]! >> 8}.${hextets[6]! & 255}.${hextets[7]! >> 8}.${hextets[7]! & 255}`;
}

function embeddedIpv4(hextets: number[]): string | null {
  const head = hextets.slice(0, 6);
  const compatible = head.every((part) => part === 0);
  const mapped = head.slice(0, 5).every((part) => part === 0) && head[5] === 0xffff;
  const translated = head.slice(0, 4).every((part) => part === 0) && head[4] === 0xffff && head[5] === 0;
  const nat64 = hextets[0] === 0x64 && hextets[1] === 0xff9b && hextets.slice(2, 6).every((part) => part === 0);
  if (!compatible && !mapped && !translated && !nat64) return null;
  return ipv4FromHextets(hextets);
}

function isBlockedIpv4(ip: string): boolean {
  if (ip === "0.0.0.0" || ip === "255.255.255.255") return true;
  if (ip.startsWith("127.") || ip.startsWith("10.") || ip.startsWith("192.168.") || ip.startsWith("169.254.") || ip.startsWith("0.")) {
    return true;
  }
  const match = ip.match(/^172\.(\d+)\./);
  if (!match) return false;
  const second = Number(match[1]);
  return second >= 16 && second <= 31;
}

export function isBlockedIp(ip: string): boolean {
  const raw = ip.toLowerCase().replace(/^\[|\]$/g, "").split("%")[0] ?? "";
  if (isIP(raw) === 4) return isBlockedIpv4(raw);
  const hextets = expandIpv6(raw);
  if (!hextets) return raw.includes(":") || isIP(raw) === 6;
  if ((hextets[0]! & 0xff00) === 0xff00) return true;
  if (hextets.every((part) => part === 0)) return true;
  if (hextets.slice(0, 7).every((part) => part === 0) && hextets[7] === 1) return true;
  if ((hextets[0]! & 0xfe00) === 0xfc00) return true;
  if ((hextets[0]! & 0xffc0) === 0xfe80) return true;
  const embedded = embeddedIpv4(hextets);
  if (embedded) return isBlockedIpv4(embedded);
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
