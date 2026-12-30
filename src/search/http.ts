import { fetchJson, fetchPublic } from "@/scraper/fetcher";

const UA = "DXICABot/1.0 (https://dxica.local/bot; public page reader)";

export async function getJson<T>(url: string, signal: AbortSignal, headers?: Record<string, string>): Promise<T> {
  return fetchJson<T>(url, signal, { "User-Agent": UA, ...headers });
}

export async function getText(url: string, signal: AbortSignal): Promise<{ url: string; text: string; contentType: string; status: number }> {
  const result = await fetchPublic(url, signal);
  return { url: result.url, text: result.text, contentType: result.contentType, status: result.status };
}

export async function postJson<T>(url: string, body: unknown, signal: AbortSignal, headers: Record<string, string>): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": UA, ...headers },
    body: JSON.stringify(body),
    signal,
  });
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
