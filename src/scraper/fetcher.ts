import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { LIMITS } from "../config/limits";
import { offLimits } from "../config/networks";
import { assertPublicHttpUrl as assertPublicAddress, isBlockedIp } from "./ssrf";

const USER_AGENT = "DXICABot/1.0 (https://dxica.local/bot; public page reader)";
const hostTimes = new Map<string, number>();
const robotsCache = new Map<string, { fetchedAt: number; body: string }>();

export type Fetched = {
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
  text: string;
};

/** Runs before every request and every redirect. */
function assertPublicHttpUrl(raw: string): URL {
  const network = offLimits(raw);
  if (network) throw new Error(`${network} does not allow automated reading.`);
  return assertPublicAddress(raw);
}

async function waitForHost(host: string) {
  const last = hostTimes.get(host) ?? 0;
  const wait = LIMITS.perHostIntervalMs - (Date.now() - last);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  hostTimes.set(host, Date.now());
}

export async function resolvePublicIp(hostname: string): Promise<string> {
  const records = await lookup(hostname, { all: true });
  if (!records.length) throw new Error("Host did not resolve.");
  for (const record of records) {
    if (isBlockedIp(record.address)) {
      throw new Error("That address is not allowed.");
    }
  }
  return records[0]!.address;
}

function requestOnce(
  url: URL,
  ip: string,
  signal: AbortSignal,
  headers?: Record<string, string>,
  maxBytes: number = LIMITS.fetchMaxBytes,
): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: Buffer }> {
  const lib = url.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = lib(
      {
        protocol: url.protocol,
        host: ip,
        servername: url.hostname,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers: {
          Host: url.host,
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml,application/xml,application/json;q=0.9,*/*;q=0.8",
          ...headers,
        },
        timeout: LIMITS.fetchTimeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("error", reject); // Stopping halfway raises this on the response. Unhandled, it takes the server down.
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            req.destroy();
            reject(new Error(`Response is larger than ${Math.round(maxBytes / 1048576)} MB.`));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    const onAbort = () => {
      req.destroy();
      reject(new Error("Fetch aborted."));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("Fetch timed out."));
    });
    req.on("error", reject);
    req.end();
  });
}

function robotsAllows(body: string, pathname: string): boolean {
  const lines = body.split(/\r?\n/);
  let applies = false;
  const disallows: string[] = [];
  for (const raw of lines) {
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;
    const [keyRaw, ...rest] = line.split(":");
    const key = keyRaw?.trim().toLowerCase();
    const value = rest.join(":").trim();
    if (key === "user-agent") {
      applies = value === "*" || value.toLowerCase().includes("dxicabot");
    } else if (applies && key === "disallow" && value) {
      disallows.push(value);
    }
  }
  return !disallows.some((rule) => pathname.startsWith(rule));
}

async function loadRobots(origin: string, signal: AbortSignal): Promise<string> {
  const cached = robotsCache.get(origin);
  if (cached && Date.now() - cached.fetchedAt < 60 * 60 * 1000) return cached.body;
  try {
    const robotsUrl = new URL("/robots.txt", origin);
    const ip = await resolvePublicIp(robotsUrl.hostname);
    await waitForHost(robotsUrl.hostname);
    const result = await requestOnce(robotsUrl, ip, signal);
    const body = result.status >= 200 && result.status < 300 ? result.body.toString("utf8") : "";
    robotsCache.set(origin, { fetchedAt: Date.now(), body });
    return body;
  } catch {
    robotsCache.set(origin, { fetchedAt: Date.now(), body: "" });
    return "";
  }
}

export async function safeFetch(raw: string, signal: AbortSignal, redirects = 0): Promise<Fetched> {
  if (redirects > LIMITS.maxRedirects) throw new Error("Too many redirects.");
  const url = assertPublicHttpUrl(raw);
  const robots = await loadRobots(url.origin, signal);
  if (robots && !robotsAllows(robots, url.pathname)) {
    throw new Error("robots.txt disallows this path.");
  }
  const ip = await resolvePublicIp(url.hostname);
  await waitForHost(url.hostname);
  const result = await requestOnce(url, ip, signal);
  if (result.status >= 300 && result.status < 400) {
    const location = result.headers.location;
    const next = Array.isArray(location) ? location[0] : location;
    if (!next) throw new Error("Redirect is missing a location.");
    const resolved = new URL(next, url).toString();
    return safeFetch(resolved, signal, redirects + 1);
  }
  const contentType = String(result.headers["content-type"] ?? "");
  return {
    url: url.toString(),
    status: result.status,
    contentType,
    body: result.body,
    text: result.body.toString("utf8"),
  };
}

export async function fetchPublic(raw: string, signal: AbortSignal, redirects = 0, headers?: Record<string, string>, maxBytes?: number): Promise<Fetched> {
  if (redirects > LIMITS.maxRedirects) throw new Error("Too many redirects.");
  const url = assertPublicHttpUrl(raw);
  const ip = await resolvePublicIp(url.hostname);
  await waitForHost(url.hostname);
  const result = await requestOnce(url, ip, signal, headers, maxBytes);
  if (result.status >= 300 && result.status < 400) {
    const location = result.headers.location;
    const next = Array.isArray(location) ? location[0] : location;
    if (!next) throw new Error("Redirect is missing a location.");
    return fetchPublic(new URL(next, url).toString(), signal, redirects + 1, headers, maxBytes);
  }
  const contentType = String(result.headers["content-type"] ?? "");
  return {
    url: url.toString(),
    status: result.status,
    contentType,
    body: result.body,
    text: result.body.toString("utf8"),
  };
}

export async function fetchJson<T>(url: string, signal: AbortSignal, headers?: Record<string, string>, redirects = 0): Promise<T> {
  if (redirects > LIMITS.maxRedirects) throw new Error("Too many redirects.");
  const parsed = assertPublicHttpUrl(url);
  const ip = await resolvePublicIp(parsed.hostname);
  await waitForHost(parsed.hostname);
  const result = await requestOnce(parsed, ip, signal, { Accept: "application/json", ...headers });
  if (result.status >= 300 && result.status < 400) {
    const location = result.headers.location;
    const next = Array.isArray(location) ? location[0] : location;
    if (!next) throw new Error("Redirect is missing a location.");
    return fetchJson<T>(new URL(next, parsed).toString(), signal, headers, redirects + 1);
  }
  if (result.status < 200 || result.status >= 300) throw new Error(`Request failed (${result.status}).`);
  return JSON.parse(result.body.toString("utf8")) as T;
}
