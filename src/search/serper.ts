import { LIMITS } from "@/config/limits";
import { offLimits } from "@/config/networks";
import { paidRequest } from "@/server/spend";
import type { FoundCard } from "./types";

type SerperImage = { title?: string; imageUrl?: string; imageWidth?: number; imageHeight?: number; thumbnailUrl?: string; domain?: string; link?: string };
type SerperNews = { title?: string; link?: string; imageUrl?: string; source?: string };
type SerperVideo = { title?: string; link?: string; imageUrl?: string; source?: string };
type SerperWeb = { title?: string; link?: string; snippet?: string };

export const SERPER_CREDITS_ERROR = "Serper is out of credits.";

function serperOutOfCredits(status: number, body: string): boolean {
  return /not enough credits/i.test(body) || status === 402;
}

/** Playground values: images accept 10 or 100; search, news and videos use 10. */
export function serperNum(path: string): number {
  return path === "images" ? 100 : 10;
}

async function serper<T>(path: string, q: string, key: string, signal: AbortSignal, extra?: Record<string, string | number>): Promise<T> {
  const num = serperNum(path);
  return paidRequest("serper", LIMITS.serperCreditUsd * (num > 10 ? 2 : 1), async (settle) => {
    const response = await fetch(`https://google.serper.dev/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": "DXICABot/1.0 (https://dxica.local/bot; public page reader)", "X-API-KEY": key },
      body: JSON.stringify({ q, num, ...extra }),
      signal,
    });
    if (!response.ok) {
      const body = await response.text();
      if (serperOutOfCredits(response.status, body)) {
        settle(0);
        throw new Error(SERPER_CREDITS_ERROR);
      }
      throw new Error(`Request failed (${response.status}).`);
    }
    const data = (await response.json()) as T & { credits?: number };
    if (typeof data.credits === "number" && data.credits >= 0) settle(data.credits * LIMITS.serperCreditUsd);
    return data;
  });
}

export async function serperImages(q: string, key: string, signal: AbortSignal, large = false, since = ""): Promise<FoundCard[]> {
  const tbs = [large ? "isz:l" : "", since].filter(Boolean).join(",");
  const data = await serper<{ images?: SerperImage[] }>("images", q, key, signal, tbs ? { tbs } : undefined);
  return (data.images ?? []).slice(0, LIMITS.keywordImageFetch).map((row, index) => ({
    sourceType: "serper-images",
    externalId: row.imageUrl ?? row.link ?? `${q}:${index}`,
    kind: "image" as const,
    url: row.link ?? row.imageUrl ?? "",
    title: row.title ?? q,
    by: row.domain ?? "",
    img: row.imageUrl ?? row.thumbnailUrl ?? "",
    thumb: row.thumbnailUrl ?? row.imageUrl ?? "",
    width: row.imageWidth,
    height: row.imageHeight,
    ar: row.imageWidth && row.imageHeight ? row.imageWidth / row.imageHeight : 1,
  })).filter((card) => card.url && card.img && !offLimits(card.img));
}

export async function serperNews(q: string, key: string, signal: AbortSignal, since = ""): Promise<FoundCard[]> {
  const data = await serper<{ news?: SerperNews[] }>("news", q, key, signal, since ? { tbs: since } : undefined);
  return (data.news ?? []).map((row, index) => ({
    sourceType: "serper-news",
    externalId: row.link ?? `${q}:news:${index}`,
    kind: "news" as const,
    url: row.link ?? "",
    title: row.title ?? q,
    by: row.source ?? "",
    img: row.imageUrl ?? "",
    thumb: row.imageUrl ?? "",
    ar: 1.6,
  })).filter((card) => card.url);
}

export async function serperVideos(q: string, key: string, signal: AbortSignal, since = ""): Promise<FoundCard[]> {
  const data = await serper<{ videos?: SerperVideo[] }>("videos", q, key, signal, since ? { tbs: since } : undefined);
  return (data.videos ?? []).map((row, index) => ({
    sourceType: "serper-videos",
    externalId: row.link ?? `${q}:video:${index}`,
    kind: "video" as const,
    url: row.link ?? "",
    title: row.title ?? q,
    by: row.source ?? "",
    img: row.imageUrl ?? "",
    thumb: row.imageUrl ?? "",
    ar: 1.6,
  })).filter((card) => card.url);
}

export async function serperWeb(q: string, key: string, signal: AbortSignal, since = ""): Promise<FoundCard[]> {
  const data = await serper<{ organic?: SerperWeb[] }>("search", q, key, signal, since ? { tbs: since } : undefined);
  return (data.organic ?? []).map((row, index) => ({
    sourceType: "serper-web",
    externalId: row.link ?? `${q}:web:${index}`,
    kind: "article" as const,
    url: row.link ?? "",
    title: row.title ?? q,
    by: row.snippet ?? "",
    img: "",
    thumb: "",
    ar: 1,
  })).filter((card) => card.url);
}
