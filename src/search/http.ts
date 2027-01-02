import { fetchJson } from "@/scraper/fetcher";

const UA = "DXICABot/1.0 (https://dxica.local/bot; public page reader)";

export async function getJson<T>(url: string, signal: AbortSignal, headers?: Record<string, string>): Promise<T> {
  return fetchJson<T>(url, signal, { "User-Agent": UA, ...headers });
}

/** Reads from a service we hold a key for. Its address is never typed by a visitor. */
export async function readJson<T>(url: string, signal: AbortSignal, headers: Record<string, string>): Promise<T> {
  const response = await fetch(url, { headers: { "User-Agent": UA, ...headers }, signal });
  if (!response.ok) throw new Error(`Request failed (${response.status}).`);
  return (await response.json()) as T;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function plainText(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
}
