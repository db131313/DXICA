import sharp from "sharp";
import { LIMITS } from "@/config/limits";
import { fetchPublic, safeFetch } from "@/scraper/fetcher";

const BROWSER_IMAGE_ACCEPT = "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8";
import { storeBytes } from "@/server/services/storage";
import type { FoundCard, ImageVariant } from "./types";

export const IMAGE_LONG_SIDES = [640, 1280, 2048] as const;
export const IMAGE_QUALITY = 85;
export const MIN_SHARP_LONG = 600;
export const TINY_LONG = 600;

const YOUTUBE_HOST = /(?:^|\.)youtube\.com$|(?:^|\.)youtu\.be$|(?:^|\.)youtube-nocookie\.com$/i;

export type MeasuredImage = {
  body: Buffer;
  contentType: string;
  width: number;
  height: number;
  animated: boolean;
};

export function longSide(width: number, height: number): number {
  return Math.max(width, height);
}

export function youtubeId(raw: string): string | null {
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^www\./, "");
    if (!YOUTUBE_HOST.test(host)) return null;
    if (host === "youtu.be") return url.pathname.split("/").filter(Boolean)[0] ?? null;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] === "shorts" || parts[0] === "embed" || parts[0] === "live") return parts[1] ?? null;
    return url.searchParams.get("v");
  } catch {
    return null;
  }
}

/** YouTube's own still, shown from YouTube and never copied. `CardImage` uses the smaller one when there is no large one. */
export function youtubeStill(id: string): Pick<FoundCard, "img" | "thumb" | "width" | "height" | "ar"> {
  return { img: `https://i.ytimg.com/vi/${id}/maxresdefault.jpg`, thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, width: 1280, height: 720, ar: 16 / 9 };
}

/** YouTube serves a 120×90 grey card when a larger still does not exist. */
export function isYoutubePlaceholder(width: number, height: number, url = ""): boolean {
  if (width === 120 && height === 90) return true;
  return /i\.ytimg\.com\/vi\//i.test(url) && width <= 120 && height <= 90;
}

export function metaImageUrls(html: string, pageUrl: string): string[] {
  const found: string[] = [];
  const patterns = [
    /<meta[^>]+(?:property|name)=["'](?:og:image(?::url|:secure_url)?|twitter:image(?::src)?)["'][^>]+content=["']([^"']+)["']/gi,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image(?::url|:secure_url)?|twitter:image(?::src)?)["']/gi,
  ];
  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern)) {
      const value = match[1]?.trim().replace(/&amp;/g, "&");
      if (!value) continue;
      try {
        const abs = new URL(value, pageUrl).toString();
        if (!found.includes(abs)) found.push(abs);
      } catch {
        /* skip bad urls */
      }
    }
  }
  return found;
}

export async function fetchPageImages(pageUrl: string, signal: AbortSignal): Promise<string[]> {
  if (!/^https?:/i.test(pageUrl)) return [];
  try {
    const page = await safeFetch(pageUrl, signal);
    if (page.status < 200 || page.status >= 400) return [];
    return metaImageUrls(page.text, page.url);
  } catch {
    return [];
  }
}

function unique(urls: (string | undefined)[]): string[] {
  const out: string[] = [];
  for (const url of urls) {
    const value = url?.trim() ?? "";
    if (!value || out.includes(value)) continue;
    out.push(value);
  }
  return out;
}

function isImageResult(card: FoundCard): boolean {
  return card.sourceType === "serper-images" || card.kind === "image";
}

function isPreviewResult(card: FoundCard): boolean {
  return card.kind === "news" || card.kind === "video" || card.kind === "article" || card.sourceType === "serper-news" || card.sourceType === "serper-videos" || card.sourceType === "serper-web";
}

export async function downloadImage(url: string, signal: AbortSignal): Promise<MeasuredImage | null> {
  if (!url || url.startsWith("/")) return null;
  try {
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(LIMITS.imageFetchTimeoutMs)]);
    const fetched = await fetchPublic(url, timeout, 0, { Accept: BROWSER_IMAGE_ACCEPT }, LIMITS.imageMaxBytes);
    if (fetched.status < 200 || fetched.status >= 300) return null;
    if (!fetched.contentType.startsWith("image/") || fetched.contentType.includes("svg")) return null;
    const meta = await sharp(fetched.body, { animated: true, failOn: "none" }).metadata();
    const width = meta.width ?? 0;
    const height = meta.pageHeight ?? meta.height ?? 0;
    if (!width || !height) return null;
    if (isYoutubePlaceholder(width, height, fetched.url || url)) return null;
    return {
      body: fetched.body,
      contentType: fetched.contentType,
      width,
      height,
      animated: (meta.pages ?? 1) > 1,
    };
  } catch {
    return null;
  }
}

async function considerUrls(
  urls: string[],
  best: MeasuredImage | null,
  signal: AbortSignal,
): Promise<{ best: MeasuredImage | null; done: boolean }> {
  let current = best;
  for (const url of unique(urls)) {
    if (signal.aborted) break;
    const measured = await downloadImage(url, signal);
    if (!measured) continue;
    if (!current || longSide(measured.width, measured.height) > longSide(current.width, current.height)) current = measured;
    if (longSide(measured.width, measured.height) >= 1200) return { best: current, done: true };
  }
  return { best: current, done: false };
}

export async function chooseBestImage(card: FoundCard, signal: AbortSignal): Promise<{ image: MeasuredImage | null; thumbOnly: boolean }> {
  let best: MeasuredImage | null = null;

  if (isImageResult(card)) {
    let step = await considerUrls([card.img], best, signal);
    best = step.best;
    if (best && longSide(best.width, best.height) >= 800) return { image: best, thumbOnly: false };
    const pageImages = card.url ? await fetchPageImages(card.url, signal) : [];
    step = await considerUrls(pageImages, best, signal);
    best = step.best;
    if (best && longSide(best.width, best.height) >= 800) return { image: best, thumbOnly: false };
    const beforeThumb = best;
    step = await considerUrls(card.thumb && card.thumb !== card.img ? [card.thumb] : [], best, signal);
    const usedThumb = Boolean(step.best && step.best !== beforeThumb);
    return { image: step.best, thumbOnly: usedThumb || (!beforeThumb && Boolean(step.best)) };
  }

  if (isPreviewResult(card)) {
    const pageImages = card.url ? await fetchPageImages(card.url, signal) : [];
    let step = await considerUrls(pageImages, best, signal);
    best = step.best;
    if (step.done) return { image: best, thumbOnly: false };
    step = await considerUrls([card.img, card.thumb], best, signal);
    return { image: step.best, thumbOnly: false };
  }

  let step = await considerUrls([card.img, card.thumb], best, signal);
  best = step.best;
  if (step.done) return { image: best, thumbOnly: false };
  const pageImages = card.url ? await fetchPageImages(card.url, signal) : [];
  step = await considerUrls(pageImages, best, signal);
  return { image: step.best, thumbOnly: false };
}

function targetLongSides(originalLong: number): number[] {
  const cap = IMAGE_LONG_SIDES[IMAGE_LONG_SIDES.length - 1]!;
  const sizes: number[] = IMAGE_LONG_SIDES.filter((side) => side < originalLong && side <= cap);
  const largest = Math.min(originalLong, cap);
  if (!sizes.length || sizes[sizes.length - 1] !== largest) sizes.push(largest);
  return [...new Set(sizes)].sort((a, b) => a - b);
}

async function encodeWebp(body: Buffer, long: number, originalLong: number, animated: boolean): Promise<{ bytes: Buffer; width: number; height: number }> {
  const pipeline = sharp(body, { animated, failOn: "none" }).rotate();
  if (long < originalLong) {
    pipeline.resize({
      width: long,
      height: long,
      fit: "inside",
      withoutEnlargement: true,
    });
  }
  const bytes = await pipeline.webp({ quality: IMAGE_QUALITY, effort: 2 }).toBuffer();
  const meta = await sharp(bytes, { animated, failOn: "none" }).metadata();
  return { bytes, width: meta.width ?? long, height: meta.pageHeight ?? meta.height ?? long };
}

export async function storeImageVariants(measured: MeasuredImage): Promise<{
  img: string;
  thumb: string;
  srcset: string;
  placeholder: string;
  variants: ImageVariant[];
  width: number;
  height: number;
  ar: number;
}> {
  const originalLong = longSide(measured.width, measured.height);
  const variants: ImageVariant[] = [];
  for (const side of targetLongSides(originalLong)) {
    const encoded = await encodeWebp(measured.body, side, originalLong, measured.animated);
    const url = await storeBytes(encoded.bytes, "image/webp", "webp");
    variants.push({ url, width: encoded.width, height: encoded.height });
  }
  const placeholderBytes = await sharp(measured.body, { failOn: "none" })
    .rotate()
    .resize({ width: 32, height: 32, fit: "inside", withoutEnlargement: true })
    .blur(8)
    .webp({ quality: 40 })
    .toBuffer();
  const largest = variants[variants.length - 1]!;
  const smallest = variants[0]!;
  return {
    img: largest.url,
    thumb: smallest.url,
    srcset: variants.map((item) => `${item.url} ${item.width}w`).join(", "),
    placeholder: `data:image/webp;base64,${placeholderBytes.toString("base64")}`,
    variants,
    width: measured.width,
    height: measured.height,
    ar: measured.width / measured.height,
  };
}

export async function enrichCardImage(card: FoundCard, signal: AbortSignal): Promise<FoundCard> {
  const prepared = await prepareCardImage(card, signal);
  return prepared.card;
}

export async function prepareCardImage(card: FoundCard, signal: AbortSignal): Promise<{ card: FoundCard; replace: boolean }> {
  if ((!card.img && !card.thumb && !card.url) || card.img.startsWith("/")) return { card, replace: false }; // The second is already our own copy.
  const video = youtubeId(card.url);
  if (video) return { card: { ...card, ...youtubeStill(video) }, replace: false };
  const timeout = AbortSignal.any([signal, AbortSignal.timeout(LIMITS.imageFetchTimeoutMs * 3)]);
  try {
    const chosen = await chooseBestImage(card, timeout);
    if (!chosen.image) {
      if (!card.img && card.url) {
        const pageImages = await fetchPageImages(card.url, timeout);
        if (pageImages[0]) return { card: { ...card, img: pageImages[0], thumb: pageImages[0] }, replace: false };
      }
      return { card, replace: card.kind === "image" || card.sourceType === "serper-images" };
    }
    const stored = await storeImageVariants(chosen.image);
    const replace = chosen.thumbOnly && (card.kind === "image" || card.sourceType === "serper-images");
    return { card: { ...card, ...stored }, replace };
  } catch (error) {
    console.error("DXICA: could not prepare image", card.sourceType, error);
    return { card, replace: false };
  }
}

export function isTinyImage(card: { width?: number; height?: number }): boolean {
  if (!card.width || !card.height) return false;
  return longSide(card.width, card.height) < TINY_LONG;
}
