"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ImageVariant } from "@/search/types";
import { enqueueImage } from "./image-queue";

function longSide(item: ImageVariant): number {
  return Math.max(item.width || 0, item.height || 0);
}

function parseVariants(src: string, srcset?: string, variants?: ImageVariant[]): ImageVariant[] {
  if (variants?.length) return [...variants].sort((a, b) => longSide(a) - longSide(b));
  if (srcset) {
    const parsed = srcset.split(",").map((part) => {
      const [url, width] = part.trim().split(/\s+/);
      return { url: url ?? "", width: Number.parseInt(width ?? "0", 10) || 0, height: 0 };
    }).filter((item) => item.url);
    if (parsed.length) return parsed.sort((a, b) => a.width - b.width);
  }
  return src ? [{ url: src, width: 0, height: 0 }] : [];
}

function pickVariant(variants: ImageVariant[], needed: number, loadedLong: number): ImageVariant {
  const wanted = Math.max(needed, loadedLong);
  return variants.find((item) => (longSide(item) || Number.POSITIVE_INFINITY) >= wanted) ?? variants[variants.length - 1] ?? { url: "", width: 0, height: 0 };
}

function neededPixels(node: HTMLElement): { css: number; device: number } {
  const tile = (node.closest(".tile") as HTMLElement | null) ?? node;
  const rect = tile.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  // Tiles are drawn larger than they appear and then scaled down, so the
  // bitmap has to cover the drawn box as well as the on-screen box.
  const cssLong = Math.ceil(Math.max(rect.width, rect.height, tile.offsetWidth, tile.offsetHeight, 1));
  return { css: cssLong, device: Math.ceil(cssLong * dpr) };
}

export function CardImage({
  src,
  srcset,
  variants,
  placeholder,
  alt,
  style,
  onError,
}: {
  src: string;
  srcset?: string;
  variants?: ImageVariant[];
  placeholder?: string;
  alt: string;
  style?: React.CSSProperties;
  onError?: () => void;
}) {
  const wrapRef = useRef<HTMLSpanElement>(null);
  const loadedLong = useRef(0);
  const failed = useRef(onError);
  const [ready, setReady] = useState(false);
  const [current, setCurrent] = useState("");
  const [sizes, setSizes] = useState("320px");
  const [keptWidth, setKeptWidth] = useState(0);
  const list = useMemo(() => parseVariants(src, srcset, variants), [src, srcset, variants]);
  const keptSrcset = useMemo(() => {
    const kept = list.filter((item) => !longSide(item) || longSide(item) >= keptWidth);
    return (kept.length ? kept : list).map((item) => (item.width ? `${item.url} ${item.width}w` : item.url)).join(", ");
  }, [list, keptWidth]);

  useEffect(() => {
    failed.current = onError;
  }, [onError]);

  useEffect(() => {
    const node = wrapRef.current;
    if (!node || !list.length) return;
    loadedLong.current = 0;
    setReady(false);
    setCurrent("");
    setKeptWidth(0);
    let cancel: (() => void) | undefined;

    const load = async () => {
      const needed = neededPixels(node);
      setSizes(`${needed.css}px`);
      const next = pickVariant(list, needed.device, loadedLong.current);
      if (!next.url) return;
      if (longSide(next) && longSide(next) < loadedLong.current) return;
      await new Promise<void>((resolve, reject) => {
        const image = new Image();
        image.referrerPolicy = "no-referrer";
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("image failed"));
        image.src = next.url;
      });
      loadedLong.current = Math.max(loadedLong.current, longSide(next) || needed.device);
      setKeptWidth(loadedLong.current);
      setCurrent(next.url);
      setReady(true);
    };

    const start = (visible: boolean) => {
      cancel?.();
      cancel = enqueueImage(visible, () => load().catch(() => failed.current?.()));
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting);
        if (!loadedLong.current && visible) start(true);
        else if (visible) void load().catch(() => undefined);
      },
      { rootMargin: "240px" },
    );
    observer.observe(node);
    const rect = node.getBoundingClientRect();
    const visible = rect.bottom > -240 && rect.top < window.innerHeight + 240 && rect.right > 0 && rect.left < window.innerWidth;
    if (visible) start(true);

    const upgrade = window.setInterval(() => {
      if (!loadedLong.current) return;
      const needed = neededPixels(node);
      setSizes(`${needed.css}px`);
      const next = pickVariant(list, needed.device, loadedLong.current);
      if (longSide(next) > loadedLong.current) void load().catch(() => undefined);
    }, 350);

    return () => {
      cancel?.();
      observer.disconnect();
      window.clearInterval(upgrade);
    };
  }, [list]);

  return (
    <span ref={wrapRef} className="pic">
      <span className="ph" style={placeholder ? { backgroundImage: `url("${placeholder}")` } : undefined} aria-hidden="true" />
      {current ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt={alt}
          src={current}
          srcSet={keptSrcset || srcset}
          sizes={sizes}
          draggable={false}
          referrerPolicy="no-referrer"
          className={ready ? "ready" : ""}
          style={style}
          onError={() => failed.current?.()}
        />
      ) : null}
    </span>
  );
}
