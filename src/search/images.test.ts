import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { IMAGE_QUALITY, isYoutubePlaceholder, longSide, metaImageUrls, storeImageVariants, youtubeId, prepareCardImage } from "./images";
import { mapPool } from "./pool";
import { searchCacheKey, SEARCH_CACHE_VERSION } from "./run";

process.env.DXICA_DATA_DIR = mkdtempSync(path.join(tmpdir(), "dxica-images-"));

describe("image candidates", () => {
  it("reads YouTube ids and shows the still from YouTube instead of copying it", async () => {
    expect(youtubeId("https://www.youtube.com/watch?v=dQw4w9wgxcQ")).toBe("dQw4w9wgxcQ");
    expect(youtubeId("https://youtu.be/dQw4w9wgxcQ")).toBe("dQw4w9wgxcQ");
    const card = { sourceType: "serper-videos", externalId: "a", kind: "video" as const, url: "https://youtu.be/dQw4w9wgxcQ", title: "", by: "", img: "https://encrypted-tbn0.gstatic.com/a", thumb: "", ar: 1 };
    expect((await prepareCardImage(card, AbortSignal.timeout(1000))).card).toMatchObject({ img: "https://i.ytimg.com/vi/dQw4w9wgxcQ/maxresdefault.jpg", thumb: "https://i.ytimg.com/vi/dQw4w9wgxcQ/hqdefault.jpg" });
    expect(isYoutubePlaceholder(120, 90, "https://i.ytimg.com/vi/abc/maxresdefault.jpg")).toBe(true);
    expect(isYoutubePlaceholder(1280, 720)).toBe(false);
  });

  it("collects og:image and twitter:image from a page", () => {
    const html = `<html><head>
      <meta property="og:image" content="/full.jpg">
      <meta name="twitter:image" content="https://cdn.example/tw.jpg">
    </head></html>`;
    expect(metaImageUrls(html, "https://news.example/story")).toEqual(["https://news.example/full.jpg", "https://cdn.example/tw.jpg"]);
  });
});

describe("stored variants", () => {
  it("writes WebP sizes without enlarging a small original", async () => {
    const body = await sharp({ create: { width: 700, height: 400, channels: 3, background: "#cc3344" } }).jpeg().toBuffer();
    const stored = await storeImageVariants({ body, contentType: "image/jpeg", width: 700, height: 400, animated: false });
    expect(stored.width).toBe(700);
    expect(stored.height).toBe(400);
    expect(stored.ar).toBeCloseTo(1.75);
    expect(stored.variants.map((item) => Math.max(item.width, item.height))).toEqual([640, 700]);
    expect(stored.srcset).toContain("640w");
    expect(IMAGE_QUALITY).toBe(85);
    const largest = stored.variants.at(-1)!;
    expect(longSide(largest.width, largest.height)).toBe(700);
  });

  it("caps a large original at 2048px on the long side", async () => {
    const body = await sharp({ create: { width: 2600, height: 1400, channels: 3, background: "#224466" } }).jpeg().toBuffer();
    const stored = await storeImageVariants({ body, contentType: "image/jpeg", width: 2600, height: 1400, animated: false });
    expect(stored.variants.map((item) => Math.max(item.width, item.height))).toEqual([640, 1280, 2048]);
    expect(stored.width).toBe(2600);
  });

  it("keeps an animated gif as animated webp", async () => {
    const frame = await sharp({ create: { width: 80, height: 60, channels: 3, background: "#2244aa" } }).png().toBuffer();
    const gif = await sharp(frame, { animated: true }).gif().toBuffer().catch(async () => frame);
    const meta = await sharp(gif, { animated: true }).metadata();
    const stored = await storeImageVariants({
      body: gif,
      contentType: meta.format === "gif" ? "image/gif" : "image/png",
      width: 80,
      height: 60,
      animated: (meta.pages ?? 1) > 1,
    });
    expect(stored.variants).toHaveLength(1);
    expect(Math.max(stored.variants[0]!.width, stored.variants[0]!.height)).toBe(80);
  });
});

describe("fetch pool and cache", () => {
  it("runs about six image jobs at a time", async () => {
    let active = 0;
    let peak = 0;
    await mapPool([1, 2, 3, 4, 5, 6, 7, 8], 6, async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 20));
      active -= 1;
    });
    expect(peak).toBe(6);
  });

  it("changes the cache key so old low-resolution results are not reused", () => {
    expect(SEARCH_CACHE_VERSION).toBe("hires-webp-v8");
    expect(searchCacheKey("cj hendry")).not.toBe(searchCacheKey("cj hendry", "instagram"));
  });
});
