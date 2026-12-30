"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BGS, BG_FX, CARD_KEYS, MORE_FONTS, TEXT_KEYS, TONES, cardCss, defaultDesign, fontStack, sanitizeDesign, type LayoutId, type PageDesign } from "@/styles/registry";
import { HANDLE_PLATFORMS } from "@/search/query";
import { cardsFromBundle, designFromBundle, type Bundle, type EditorCard } from "./cards";
import { Backdrop, FX_NAMES } from "./Backdrop";
import { CardImage } from "./CardImage";
import { D3, ICONS, LIVE, LOOKS, NAMES, fitPlaceToPixels, layoutCards, type Place } from "./layouts";
import { MORE_LOOKS, SPIN, stageTransform } from "./layouts-more";
import { Logo } from "./Logo";
import { Sheet } from "./Sheet";
import { newCam, useGrab } from "./useGrab";

type Tile = EditorCard & {
  at: Place;
  to: Place | null;
  settled: boolean;
  w: number;
  h: number;
  op: number;
  pixelScale?: number;
};

type Section = null | "layout" | "background" | "style";
type SheetName = "publish" | "upgrade" | "billing" | "link" | "image";
const ALL_LOOKS = [...LOOKS.map(([id, look]) => [id, { ...look, fx: "", hue: 265 }] as const), ...MORE_LOOKS];
const BACK_ICON = "M2 3h20v18H2zM4 5v9l5-5 5 5 3-3 3 3V5zM15 7h2v2h-2z";

const roll = (n: number) => Math.floor(Math.random() * n);

const INK: [string, string][] = [
  ["#e9484a", "#fff"],
  ["#1d2bd8", "#fff"],
  ["#f2c230", "#111"],
  ["#111", "#fff"],
  ["#d9e4dd", "#111"],
  ["#ff9ec4", "#111"],
];

const STYLE_ICON = "M3 5h18v2H3zM3 11h18v2H3zM3 17h18v2H3zM7 3h3v6H7zM14 9h3v6h-3zM6 15h3v6H6z";
const SHUFFLE_ICON = "M2 6h5l10 12h1v-3l5 4-5 4v-3h-2L6 8H2zM2 18h4l3-3 1 2-3 3H2zM13 9l3-3h2V3l5 4-5 4V8h-1l-3 3z";

function stageCloser(layout: LayoutId, push: number): number {
  switch (layout) {
    case "vortex": return -120;
    case "galaxy": return -180;
    case "ribbon": return -160;
    case "knot": return -220;
    case "cube": return -240;
    case "gyro": return -160;
    case "bloom": return -200;
    case "dome": return 760;
    case "orbit":
    case "drum":
      return -push;
    default:
      return 0;
  }
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function val(card: EditorCard, key: "title" | "by" | "url" | "img") {
  const edited = card.edit[key];
  return typeof edited === "string" ? edited : card[key];
}

export function DxicaApp({
  published,
  initial,
  previewCommit,
}: {
  published?: Bundle & { appUrl?: string; showBadge?: boolean; report?: boolean };
  initial?: Bundle;
  previewCommit?: string;
}) {
  const router = useRouter();
  const saved = published ?? initial;
  const [query, setQuery] = useState(saved?.page.query || saved?.page.keywords || "");
  const [on, setOn] = useState(Boolean(saved));
  const [design, setDesign] = useState<PageDesign>(() => (saved ? designFromBundle(saved, defaultDesign()) : defaultDesign()));
  const [cards, setCards] = useState<EditorCard[]>(() => (saved ? cardsFromBundle(saved) : []));
  const [pageId, setPageId] = useState(saved?.page.id ?? "");
  const [status, setStatus] = useState(initial?.page.searchMessage ?? "");
  // The dock works like radio buttons: one value, so two sections can never be open together.
  const [section, setSection] = useState<Section>(null);
  const styling = section === "style";
  const [selected, setSelected] = useState<string | null>(null);
  const [scope, setScope] = useState<"one" | "all">("one");
  const [tab, setTab] = useState("Card");
  const [more, setMore] = useState(false);
  const [sheet, setSheet] = useState<SheetName | null>(null);
  const [lastSheet, setLastSheet] = useState<SheetName | null>(null); // Keeps the words in place while the modal leaves.
  const [interval, setBillInterval] = useState<"month" | "year">("month");
  const [busy, setBusy] = useState(false);
  const [newUrl, setNewUrl] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [handle, setHandle] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rights, setRights] = useState(false);
  const [error, setError] = useState("");
  const [platform, setPlatform] = useState<string | undefined>();
  const [touched, setTouched] = useState(saved?.page.styleTouched ?? false);
  const [plan, setPlan] = useState(saved?.page.plan ?? "free");
  const [lastRefresh, setLastRefresh] = useState(saved?.page.lastRefreshAt ?? null);
  const [, setHistory] = useState<{ design: PageDesign; cards: EditorCard[] }[]>([]);
  const [, setFuture] = useState<{ design: PageDesign; cards: EditorCard[] }[]>([]);
  const [searching, setSearching] = useState(initial?.page.searchStatus === "running");
  const [sources, setSources] = useState<{ id: string; input: string; sourceType: string }[]>(initial?.sources ?? []);
  const [continueDraft, setContinueDraft] = useState<{ id: string; query: string } | null>(null);
  const [pollGen, setPollGen] = useState(0);
  const dirtyRef = useRef(true);
  const searchSeq = useRef(0);
  const cardsRef = useRef(cards);
  const undoRef = useRef<() => void>(() => undefined);
  const redoRef = useRef<() => void>(() => undefined);
  const viewRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const tilesRef = useRef<Tile[]>([]);
  const tileElsRef = useRef(new Map<string, HTMLDivElement>());
  const designRef = useRef(design);
  const cam = useRef(newCam(design.layout));
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pull = useRef({ x: 0, y: 0 });
  const lookIndex = useRef(0);
  const pageIdRef = useRef(pageId);
  useGrab(viewRef, cam, design.layout, D3.has(design.layout));
  useEffect(() => {
    designRef.current = design;
  }, [design]);
  useEffect(() => {
    pageIdRef.current = pageId;
  }, [pageId]);
  useEffect(() => {
    cardsRef.current = cards;
  }, [cards]);

  const visible = cards.filter((card) => !card.hidden);
  const selectedCard = cards.find((card) => card.id === selected) ?? null;
  const bareHandle = query.trim().startsWith("@") && !query.includes(" ") && !platform;

  const snapshot = () => ({ design, cards: cards.map((card) => ({ ...card, over: { ...card.over }, edit: { ...card.edit } })) });
  const pushHistory = () => {
    setHistory((prev) => [...prev.slice(-40), snapshot()]);
    setFuture([]);
  };

  const persist = useCallback(async (nextDesign: PageDesign, nextCards: EditorCard[], styleTouched: boolean, designOnly = false) => {
    if (!pageIdRef.current || published) return;
    await fetch(`/api/pages/${pageIdRef.current}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        design: nextDesign,
        pageTitle: nextDesign.layout ? undefined : undefined,
        styleTouched,
        ...(designOnly
          ? {}
          : {
              cardOrder: nextCards.map((card) => card.id),
              cards: nextCards.map((card, index) => ({
                id: card.id,
                hidden: card.hidden,
                sortOrder: index,
                overrides: card.edit,
                styleOverrides: card.over,
              })),
            }),
      }),
    });
  }, [published]);

  useEffect(() => {
    if (published || initial) return;
    let cancelled = false;
    void fetch("/api/draft")
      .then((res) => res.json())
      .then((data: { draft: Bundle | null }) => {
        if (cancelled || !data.draft?.page) return;
        const last = data.draft.page.query || data.draft.page.keywords;
        if (!last && !data.draft.items.length) return;
        setContinueDraft({ id: data.draft.page.id, query: last || "saved page" });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [published, initial]);

  useEffect(() => {
    const names = new Set<string>();
    if ((MORE_FONTS as readonly string[]).includes(design.font)) names.add(design.font);
    for (const card of cards) {
      const font = card.over.font;
      if (typeof font === "string" && (MORE_FONTS as readonly string[]).includes(font)) names.add(font);
    }
    if (!names.size) return;
    const id = "dxica-more-fonts";
    let link = document.getElementById(id) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      document.head.appendChild(link);
    }
    link.href = `https://fonts.googleapis.com/css2?${[...names].map((name) => `family=${encodeURIComponent(name)}:wght@400;700`).join("&")}&display=swap`;
  }, [design.font, cards]);

  useEffect(() => {
    document.body.classList.toggle("on", on);
    document.body.classList.toggle("d3", D3.has(design.layout));
    document.body.classList.toggle("styling", styling);
    document.body.dataset.hover = design.hover;
    const bg = design.bgImage ? `url("${design.bgImage}") center/cover` : design.bgPattern === "dots" ? `radial-gradient(#8886 1px, transparent 1.5px) 0 0/18px 18px, ${design.bg}`
      : design.bgPattern === "grid" ? `linear-gradient(#8883 1px, transparent 1px) 0 0/32px 32px, linear-gradient(90deg, #8883 1px, transparent 1px) 0 0/32px 32px, ${design.bg}`
      : design.bgPattern === "diagonal" ? `repeating-linear-gradient(45deg, #8882 0 1px, transparent 1px 12px), ${design.bg}`
      : design.bg;
    document.body.style.setProperty("--bg", bg);
    document.body.style.background = bg;
  }, [on, design, styling]);

  useEffect(() => {
    const tiles: Tile[] = cards.map((card) => {
      const prev = tilesRef.current.find((tile) => tile.id === card.id);
      return {
        ...card,
        at: prev?.at ?? { x: 0, y: (typeof window === "undefined" ? 800 : window.innerHeight) * 0.42, w: 40, h: 40, z: -400, rx: 0, ry: 0, o: 0 },
        to: prev?.to ?? null,
        settled: prev?.settled ?? false,
        pixelScale: 1,
        w: prev?.w ?? 0,
        h: prev?.h ?? 0,
        op: prev?.op ?? 0,
      };
    });
    tilesRef.current = tiles;
    dirtyRef.current = true;
    const timer = setTimeout(() => tilesRef.current.forEach((tile) => (tile.settled = true)), 1100);
    return () => clearTimeout(timer);
  }, [cards, design.layout]);

  useEffect(() => {
    dirtyRef.current = true;
  }, [design]);

  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    dirtyRef.current = true;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (document.hidden) return;
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      const d = designRef.current;
      const tiles = tilesRef.current.filter((tile) => !tile.hidden);
      const W = window.innerWidth;
      const H = window.innerHeight;
      const d3 = D3.has(d.layout);
      const view = viewRef.current;
      const stage = stageRef.current;
      if (!view || !stage || !tiles.length) return;
      if (d3) {
        if (!cam.current.held && !still && !selected) {
          cam.current.t += dt * d.speed;
          cam.current.yaw += dt * 9 * d.speed;
        }
        const c = cam.current;
        if (!c.held) {
          if (SPIN.has(d.layout)) {
            c.yaw += c.vy;
            c.pitch = Math.max(-70, Math.min(70, c.pitch + c.vp));
          } else c.target += c.vy;
          c.vy *= 0.95;
          c.vp *= 0.92;
          if (d.layout === "deck" && Math.abs(c.vy) < 0.02) c.target = Math.round(c.target);
        }
        c.lift = Math.max(-H * 0.7, Math.min(H * 0.7, c.lift));
        c.pos += (c.target - c.pos) * (still ? 1 : 0.12);
        // Magnet follows the pointer. Until there is one, the pull wanders.
        if (d.layout === "magnet" && !c.mx && !c.my) {
          pull.current.x += (Math.sin(c.t * 0.6) * W * 0.3 - pull.current.x) * 0.08;
          pull.current.y += (Math.cos(c.t * 0.45) * H * 0.22 - pull.current.y) * 0.08;
        } else {
          pull.current.x += (c.mx - pull.current.x) * 0.1;
          pull.current.y += (c.my - pull.current.y) * 0.1;
        }
      }
      if (dirtyRef.current || LIVE.has(d.layout) || tiles.some((tile) => !tile.to)) {
        const goal = layoutCards(d.layout, tiles.map((tile) => ({ ar: Number(tile.edit.shape) || Math.max(0.5, Math.min(2.4, tile.ar)), img: val(tile, "img"), tiny: Boolean(tile.tiny) })), {
          W, H, size: d.size, gap: d.gap, t: cam.current.t, pos: cam.current.pos, yaw: cam.current.yaw, pitch: cam.current.pitch, mx: pull.current.x, my: pull.current.y,
        });
        tiles.forEach((tile, i) => {
          tile.to = goal[i] ?? null;
        });
        view.style.height = d3 ? "" : `${Math.max((goal.height ?? 0) + 110, H)}px`;
        if (LIVE.has(d.layout)) dirtyRef.current = true;
      }
      if (d3) {
        stage.style.transform = stageTransform(d.layout, cam.current, H, tiles[0]?.to?.push || 0);
      } else if (stage.style.transform) stage.style.transform = "";
      if (!dirtyRef.current) return;
      let moving = false;
      const k = still ? 1 : 1 - Math.exp(-dt * 7);
      for (const tile of tilesRef.current) {
        const el = tileElsRef.current.get(tile.id);
        if (tile.hidden || !tile.to || !el) continue;
        const c = tile.at;
        const jump = Boolean(tile.to.jump && Math.abs(tile.to.z - c.z) > 700);
        const dprNow = window.devicePixelRatio || 1;
        const stageZNow = d3 ? stageCloser(d.layout, tiles[0]?.to?.push || 0) : 0;
        const nearNow = Math.max(c.z, tile.to.z);
        const perspNow = d3 ? 1100 / Math.max(40, 1100 - (nearNow + stageZNow)) : 1;
        const estimated = fitPlaceToPixels(tile.to, tile.width, tile.height, perspNow, dprNow);
        const rect = el.getBoundingClientRect();
        let pixelScale = tile.pixelScale ?? 1;
        if (tile.width && tile.height && rect.width > 2 && rect.height > 2) {
          const cover = Math.max((rect.width * dprNow) / tile.width, (rect.height * dprNow) / tile.height);
          if (cover > 1) pixelScale = Math.max(0.2, pixelScale / cover);
        }
        tile.pixelScale = pixelScale;
        const fitted = { w: Math.min(estimated.w, tile.to.w * pixelScale), h: Math.min(estimated.h, tile.to.h * pixelScale) };
        for (const p of ["x", "y", "z", "rx", "ry", "rz", "w", "h", "o"] as const) {
          const goal = p === "w" ? fitted.w : p === "h" ? fitted.h : tile.to[p] ?? 0;
          let from = c[p] ?? 0;
          let delta = goal - from;
          if ((p === "ry" || p === "rx" || p === "rz") && Math.abs(delta) > 180) {
            from += Math.round(delta / 360) * 360;
            delta = goal - from;
          }
          if (jump || Math.abs(delta) < 0.02) c[p] = goal;
          else {
            c[p] = from + delta * (LIVE.has(d.layout) && tile.settled ? 1 : k);
            moving = true;
          }
        }
        const dpr = window.devicePixelRatio || 1;
        const persp = 1100;
        const stageZ = d3 ? stageCloser(d.layout, tiles[0]?.to?.push || 0) : 0;
        const nearZ = Math.max(c.z, tile.to.z);
        const depth = Math.max(40, persp - (nearZ + stageZ));
        const perspScale = d3 ? persp / depth : 1;
        const boost = Math.min(8, Math.max(1, perspScale * dpr));
        const layoutW = Math.max(c.w, tile.to.w, 40);
        const layoutH = Math.max(c.h, tile.to.h, 40);
        const drawW = layoutW * boost;
        const drawH = layoutH * boost;
        const show = Math.max(0.05, Math.min(c.w / layoutW, c.h / layoutH));
        el.style.transform = `translate3d(${c.x - drawW / 2}px,${c.y - drawH / 2}px,${c.z}px) rotateY(${c.ry}deg) rotateX(${c.rx + d.tilt}deg) rotateZ(${c.rz ?? 0}deg) scale(${show / boost})`;
        const two = tile.to.two ? "1" : "";
        if (el.dataset.two !== two) el.dataset.two = two;
        const off = c.o < 0.35 ? "1" : "";
        if (el.dataset.off !== off) el.dataset.off = off;
        if (tile.w !== drawW || tile.h !== drawH) {
          el.style.width = `${drawW}px`;
          el.style.height = `${drawH}px`;
          tile.w = drawW;
          tile.h = drawH;
        }
        if (tile.op !== c.o) {
          el.style.opacity = String(c.o);
          el.style.visibility = c.o < 0.02 ? "hidden" : "";
          tile.op = c.o;
        }
      }
      dirtyRef.current = moving || d3 || LIVE.has(d.layout);
    };
    frame = requestAnimationFrame(loop);
    const onResize = () => {
      dirtyRef.current = true;
    };
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", onResize);
    };
  }, [selected]);

  useEffect(() => {
    if (!pageId || published || !searching) return;
    const seq = searchSeq.current;
    const watched = pageId;
    const timer = setInterval(() => {
      void fetch(`/api/pages/${watched}`)
        .then((res) => res.json())
        .then((bundle: Bundle) => {
          if (seq !== searchSeq.current || watched !== pageIdRef.current) return;
          if (!bundle.items) return;
          setCards((prev) => {
            const edits = new Map(prev.map((card) => [card.id, card]));
            const next = cardsFromBundle(bundle).map((card) => {
              const old = edits.get(card.id);
              return old ? { ...card, over: old.over, edit: old.edit, hidden: old.hidden || card.hidden } : card;
            });
            if (next.length === prev.length && next.every((card, index) => card.id === prev[index]?.id && card.img === prev[index]?.img && card.srcset === prev[index]?.srcset && card.hidden === prev[index]?.hidden)) {
              return prev;
            }
            return next;
          });
          setStatus(bundle.page.searchMessage);
          setPlan(bundle.page.plan);
          setLastRefresh(bundle.page.lastRefreshAt);
          setSources(bundle.sources ?? []);
          if (bundle.page.searchStatus !== "running") setSearching(false);
        })
        .catch(() => undefined);
    }, 400);
    return () => clearInterval(timer);
  }, [pageId, searching, published, pollGen]);

  useEffect(() => {
    if (!pageId || published) return;
    // Search can keep running after the first cards appear. Save the design then, and leave card order to the search until it finishes.
    const timer = setTimeout(() => void persist(design, cards, touched, searching), 400);
    return () => clearTimeout(timer);
  }, [design, cards, touched, pageId, persist, published, searching]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redoRef.current();
        else undoRef.current();
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redoRef.current();
      }
      if (event.key === "Escape") {
        if (document.querySelector("dialog[open]")) return; // The modal closes itself first.
        setSelected(null);
        setSection(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  async function search(nextQuery = query, nextPlatform = platform) {
    const q = nextQuery.trim();
    if (!q) return;
    const seq = ++searchSeq.current;
    setPollGen(seq);
    setOn(true);
    setSection(null);
    setSelected(null);
    setStatus("Searching");
    setSearching(true);
    setCards([]);
    const res = await fetch("/api/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ q, platform: nextPlatform, pageId: pageId || undefined }),
    });
    const data = (await res.json()) as { pageId?: string; error?: string };
    if (seq !== searchSeq.current) return;
    if (!res.ok) {
      setStatus(data.error ?? "Search failed.");
      setSearching(false);
      return;
    }
    const nextId = data.pageId ?? "";
    setPageId(nextId);
    if (nextId && typeof window !== "undefined" && window.location.pathname !== `/edit/${nextId}`) {
      router.push(`/edit/${nextId}`);
    }
  }

  async function goHome() {
    searchSeq.current += 1;
    if (pageIdRef.current && !published) {
      await persist(designRef.current, cardsRef.current, touched);
    }
    setQuery("");
    setCards([]);
    setSelected(null);
    setPageId("");
    setPlatform(undefined);
    setOn(false);
    setSearching(false);
    setStatus("");
    setSection(null);
    router.push("/");
  }

  function applyDesign(patch: Partial<PageDesign>, mark = true) {
    pushHistory();
    setDesign((prev) => {
      const next = sanitizeDesign({ ...prev, ...patch });
      if (mark) setTouched(true);
      return next;
    });
  }

  function setCardStyle(key: string, value: unknown) {
    pushHistory();
    setTouched(true);
    const textKey = (TEXT_KEYS as readonly string[]).includes(key);
    if (selectedCard && scope === "one" && (CARD_KEYS as readonly string[]).includes(key)) {
      setCards((prev) =>
        prev.map((card) => {
          if (card.id !== selectedCard.id) return card;
          const over = { ...card.over, [key]: value };
          if (textKey && key !== "cap" && (over.cap ?? design.cap) === "never") over.cap = "always";
          return { ...card, over };
        }),
      );
      return;
    }
    setDesign((prev) => {
      const next = { ...prev, [key]: value } as PageDesign;
      if (textKey && key !== "cap" && next.cap === "never") next.cap = "always";
      return sanitizeDesign(next);
    });
    if ((CARD_KEYS as readonly string[]).includes(key)) {
      setCards((prev) => prev.map((card) => {
        const over = { ...card.over };
        delete over[key];
        return { ...card, over };
      }));
    }
  }

  function openSection(next: Section) {
    setSection((open) => (open === next ? null : next));
    setSelected(null);
    if (next === "style") setTab("Card");
  }
  function openSheet(next: SheetName) {
    setError("");
    setBusy(false);
    setSection(null);
    setSelected(null);
    setLastSheet(next);
    setSheet(next);
  }

  /** Cards glide to a new layout. After that, moving layouts are followed exactly. */
  function enterLayout(layout: LayoutId) {
    const { mx, my } = cam.current;
    cam.current = { ...newCam(layout), mx, my };
    tilesRef.current.forEach((tile) => (tile.settled = false));
    clearTimeout(settle.current);
    settle.current = setTimeout(() => tilesRef.current.forEach((tile) => (tile.settled = true)), 1100);
    setSelected(null);
  }
  function chooseLayout(layout: LayoutId) {
    pushHistory();
    const look = ALL_LOOKS.find((row) => row[0] === layout)?.[1];
    setDesign((prev) => sanitizeDesign(look && !touched ? { ...prev, layout, gap: look.gap, r: look.r, shadow: look.shadow, size: look.size, bw: look.bw } : { ...prev, layout }));
    enterLayout(layout);
  }

  function shuffle() {
    pushHistory();
    setTouched(true);
    lookIndex.current = (lookIndex.current + 1 + roll(ALL_LOOKS.length - 1)) % ALL_LOOKS.length;
    const [layout, look] = ALL_LOOKS[lookIndex.current]!;
    setDesign((prev) => sanitizeDesign({ ...prev, layout, gap: look.gap, r: look.r, tone: look.tone, shadow: look.shadow, bg: BGS[look.bg], bw: look.bw, size: look.size, bgFx: look.fx, bgHue: look.hue, bgImage: "" }));
    enterLayout(layout);
  }

  function undo() {
    setHistory((prev) => {
      const last = prev[prev.length - 1];
      if (!last) return prev;
      setFuture((f) => [snapshot(), ...f]);
      setDesign(last.design);
      setCards(last.cards);
      return prev.slice(0, -1);
    });
  }
  function redo() {
    setFuture((prev) => {
      const next = prev[0];
      if (!next) return prev;
      setHistory((h) => [...h, snapshot()]);
      setDesign(next.design);
      setCards(next.cards);
      return prev.slice(1);
    });
  }
  useEffect(() => {
    undoRef.current = undo;
    redoRef.current = redo;
  });

  const styleOf = (card: EditorCard) => ({ ...design, ...(scope === "one" || !selected ? card.over : {}), ...card.over });

  const panelValue = useMemo(() => {
    if (selectedCard && scope === "one") return { ...design, ...selectedCard.over };
    return design;
  }, [design, selectedCard, scope]);

  async function publish() {
    setError("");
    setBusy(true);
    try {
      await publishNow();
    } catch {
      setError("That did not go through. Try again.");
    }
    setBusy(false);
  }
  async function publishNow() {
    const sign = await fetch("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password, name: handle || email.split("@")[0] }),
    });
    if (!sign.ok) {
      const login = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!login.ok) {
        setError("Could not create or open that account.");
        return;
      }
    }
    await persist(designRef.current, cardsRef.current, touched);
    const res = await fetch(`/api/pages/${pageId}/publish`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ handle, rights }),
    });
    const data = (await res.json()) as { url?: string; error?: string };
    if (!res.ok) {
      setError(data.error ?? "Could not publish.");
      return;
    }
    window.location.href = data.url ?? "/";
  }

  async function upgrade(interval: "month" | "year") {
    const res = await fetch("/api/billing", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ interval }),
    });
    const data = (await res.json()) as { url?: string; error?: string };
    if (res.status === 401) {
      openSheet("publish");
      setError("Publish the page first, then upgrade.");
      return;
    }
    if (data.url) window.location.href = data.url;
    else setError(data.error ?? "Billing is not available.");
  }

  const autoLabel = plan === "pro" && lastRefresh ? `Updated ${relative(lastRefresh)}` : "Self-updating: off";

  return (
    <>
      {on ? <Backdrop fx={design.bgImage ? "" : design.bgFx} hue={design.bgHue} /> : <Backdrop fx="aurora" hue={265} />}
      {!published && !on && (
        <header id="hero">
          <Logo />
          <h1>Search anything. Make it your page.</h1>
        </header>
      )}
      {previewCommit && !published && !on ? (
        <p id="build-id">{previewCommit}</p>
      ) : null}
      {!published && on && (
        <button id="mark" type="button" aria-label="DXICA home" onClick={() => void goHome()}>
          <Logo />
        </button>
      )}
      {!published && (
        <div id="search">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void search();
            }}
          >
            <input
              id="q"
              autoComplete="off"
              autoFocus
              aria-label="Search"
              placeholder="Anything or @handle"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button id="go" type="submit">Generate</button>
          </form>
          {!on && continueDraft && (
            <Link id="continue" href={`/edit/${continueDraft.id}`}>
              Continue: {continueDraft.query}
            </Link>
          )}
          {bareHandle && on && (
            <div className="platforms">
              {HANDLE_PLATFORMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPlatform(item.id);
                    void search(query, item.id);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {on && !published && (
        <div id="status" role="status">
          {status || `${visible.length} results`}
        </div>
      )}
      {on && !published && (
        <div id="top">
          <button className="pill" id="auto" type="button" onClick={() => openSheet(plan === "pro" ? "billing" : "upgrade")}>
            {autoLabel}
          </button>
          <button className="pill dark" id="pub" type="button" onClick={() => openSheet("publish")}>
            Publish
          </button>
        </div>
      )}
      <main
        id="view"
        ref={viewRef}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest(".front")) return;
          setSelected(null);
          setSection((open) => (open === "style" ? open : null));
        }}
      >
        <div id="stage" ref={stageRef}>
          {cards.map((card, index) => {
            if (card.hidden) return null;
            const v = styleOf(card);
            const css = cardCss(design, card.over);
            const img = val(card, "img");
            const href = /^https?:/.test(val(card, "url")) ? val(card, "url") : "#";
            const ink = INK[index % INK.length]!;
            return (
              <div
                key={card.id}
                className={`tile${selected === card.id ? " sel" : ""}`}
                ref={(el) => {
                  if (el) {
                    tileElsRef.current.set(card.id, el);
                    dirtyRef.current = true;
                  } else {
                    tileElsRef.current.delete(card.id);
                  }
                }}
                style={css as React.CSSProperties}
              >
                <a
                  className="front"
                  draggable={false}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-cap={String(v.cap ?? design.cap)}
                  data-parts={String(v.parts ?? design.parts)}
                  data-tb={String(v.tb ?? design.tb)}
                  data-tp={String(v.tp ?? design.tp)}
                  aria-label={`${val(card, "title")}, opens ${hostOf(href)}`}
                  onClick={(event) => {
                    if (styling && !published) {
                      event.preventDefault();
                      setSelected(card.id);
                      setScope("one");
                      setTab("Card");
                    }
                  }}
                >
                  {img ? (
                    <CardImage
                      alt={val(card, "title")}
                      src={img}
                      srcset={card.srcset}
                      variants={card.variants}
                      placeholder={card.placeholder}
                      style={{ ["--px" as string]: `${Number(card.edit.px ?? 50)}%`, ["--py" as string]: `${Number(card.edit.py ?? 50)}%`, ["--zoom" as string]: String(card.edit.zoom ?? 1) }}
                      onError={() => {
                        if (card.edit.img) return;
                        setCards((prev) => prev.map((row) => (row.id === card.id ? { ...row, hidden: true } : row)));
                      }}
                    />
                  ) : (
                    <div className="poster" style={{ background: ink[0], color: ink[1] }}>
                      <span>{val(card, "title")}</span>
                    </div>
                  )}
                  <div className="cap">
                    <div>
                      <b>{val(card, "title")}</b>
                      <i>{(typeof card.edit.by === "string" ? card.edit.by : [card.by, hostOf(val(card, "url"))].filter(Boolean).join(" · ")) + " ↗"}</i>
                    </div>
                  </div>
                </a>
                <div className="back" />
              </div>
            );
          })}
        </div>
      </main>
      {on && !published && (
        <nav id="dock" aria-label="Page tools">
          {([["layout", "Layout", ICONS[design.layout]], ["background", "Backdrop", BACK_ICON], ["style", "Style", STYLE_ICON]] as const).map(([id, name, icon]) => (
            <button key={id} id={`${id}Btn`} type="button" aria-expanded={section === id} onClick={() => openSection(id)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} fillRule="evenodd" /></svg>
              {name}
            </button>
          ))}
          <button type="button" onClick={shuffle}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={SHUFFLE_ICON} /></svg>
            Shuffle
          </button>
        </nav>
      )}
      {section === "background" && !published && (
        <div id="backs" role="dialog" aria-label="Backdrop">
          <h3>Moving</h3>
          <div className="fxs">
            {BG_FX.map((fx) => (
              <button key={fx} type="button" aria-pressed={design.bgFx === fx} onClick={() => applyDesign({ bgFx: fx, bgImage: "" })}>
                <Backdrop fx={fx} hue={design.bgHue} preview />
                <span>{FX_NAMES[fx]}</span>
              </button>
            ))}
          </div>
          {design.bgFx ? (
            <div className="row"><span>Color</span><input className="hue" type="range" aria-label="Backdrop color" min={0} max={360} value={design.bgHue} onChange={(event) => applyDesign({ bgHue: Number(event.target.value) })} /></div>
          ) : null}
          <h3>Still</h3>
          <div className="sw">
            {BGS.map((bg, index) => (
              <button key={bg} type="button" aria-label={`Background ${index + 1}`} aria-pressed={!design.bgFx && design.bg === bg} style={{ background: bg }} onClick={() => applyDesign({ bg, bgImage: "", bgFx: "" })} />
            ))}
          </div>
          <Seg label="Pattern" value={design.bgPattern || ""} options={[["", "None"], ["dots", "Dots"], ["grid", "Grid"], ["diagonal", "Lines"]]} onChange={(value) => applyDesign({ bgPattern: value, bgFx: "" })} />
          <label className="field">Image link<input value={design.bgImage} placeholder="https://" onChange={(event) => applyDesign({ bgImage: event.target.value })} /></label>
        </div>
      )}
      {section === "layout" && !published && (
        <div id="menu" role="menu" aria-label="Layouts">
          <h3>Flat</h3>
          <div>
            {(Object.keys(NAMES) as LayoutId[]).filter((name) => !D3.has(name)).map((name) => (
              <button key={name} type="button" role="menuitemradio" aria-checked={design.layout === name} onClick={() => chooseLayout(name)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>
                {NAMES[name]}
              </button>
            ))}
          </div>
          <h3>3D</h3>
          <div>
            {(Object.keys(NAMES) as LayoutId[]).filter((name) => D3.has(name)).map((name) => (
              <button key={name} type="button" role="menuitemradio" aria-checked={design.layout === name} onClick={() => chooseLayout(name)}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>
                {NAMES[name]}
              </button>
            ))}
          </div>
        </div>
      )}
      {styling && !published && (
        <div id="panel" className="panel" role="dialog" aria-label="Style">
          <div className="undo">
            <button type="button" onClick={undo}>Undo</button>
            <button type="button" onClick={redo}>Redo</button>
          </div>
          <div className="seg">
            {(selectedCard ? ["Card", "Text", "Edit"] : ["Card", "Text", "Page"]).map((name) => (
              <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>
            ))}
          </div>
          {selectedCard && tab !== "Edit" && (
            <div className="scope">
              <div className="seg">
                <button type="button" aria-pressed={scope === "one"} onClick={() => setScope("one")}>This card</button>
                <button type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>All cards</button>
              </div>
            </div>
          )}
          {tab === "Card" && (
            <>
              <div className="tones">
                {Object.keys(TONES).map((name) => (
                  <button
                    key={name}
                    type="button"
                    aria-label={`${name} tone`}
                    aria-pressed={panelValue.tone === name}
                    style={{ backgroundImage: (selectedCard && val(selectedCard, "img")) || cards.find((card) => card.img && !card.hidden)?.img ? `url("${(selectedCard && val(selectedCard, "img")) || cards.find((card) => card.img && !card.hidden)?.img}")` : undefined, filter: TONES[name as keyof typeof TONES] }}
                    onClick={() => setCardStyle("tone", name)}
                  />
                ))}
              </div>
              <Range label="Corners" value={panelValue.r} min={0} max={100} onChange={(value) => setCardStyle("r", value)} />
              <Range label="Border" value={panelValue.bw} min={0} max={16} onChange={(value) => setCardStyle("bw", value)} />
              <div className="row"><span>Border color</span><input type="color" aria-label="Border color" value={panelValue.bc} onChange={(event) => setCardStyle("bc", event.target.value)} /></div>
              <Range label="Shadow" value={panelValue.shadow} min={0} max={80} onChange={(value) => setCardStyle("shadow", value)} />
              <button className="more" type="button" onClick={() => setMore((value) => !value)}>{more ? "Less" : "More"}</button>
              {more && (
                <>
                  <Range label="Opacity" value={panelValue.opacity} min={0.1} max={1} step={0.05} onChange={(value) => setCardStyle("opacity", value)} />
                  <Seg label="Blend" value={panelValue.blend} options={[["normal", "Normal"], ["multiply", "Multiply"], ["screen", "Screen"], ["overlay", "Overlay"]]} onChange={(value) => setCardStyle("blend", value)} />
                  <Range label="Tilt" value={panelValue.tilt} min={-20} max={20} onChange={(value) => setCardStyle("tilt", value)} />
                  <Seg label="Hover" value={panelValue.hover} options={[["zoom", "Zoom"], ["lift", "Lift"], ["none", "None"]]} onChange={(value) => setCardStyle("hover", value)} />
                  <Seg label="Mask" value={panelValue.mask} options={[["none", "None"], ["circle", "Circle"], ["squircle", "Soft"]]} onChange={(value) => setCardStyle("mask", value)} />
                </>
              )}
            </>
          )}
          {tab === "Text" && (
            <>
              <Seg label="Show" value={panelValue.cap} options={[["never", "Off"], ["hover", "Hover"], ["always", "On"]]} onChange={(value) => setCardStyle("cap", value)} />
              <Seg label="Content" value={panelValue.parts} options={[["both", "Both"], ["title", "Title"], ["source", "Source"]]} onChange={(value) => setCardStyle("parts", value)} />
              <div className="row">
                <span>Font</span>
                <div className="fonts">
                  {(["Sans", "Serif", "Mono", "Poster", "Hand"] as const).map((name) => (
                    <button key={name} type="button" aria-label={`${name} font`} aria-pressed={panelValue.font === name} style={{ fontFamily: fontStack(name) }} onClick={() => setCardStyle("font", name)}>Ag</button>
                  ))}
                </div>
              </div>
              <Range label="Size" value={panelValue.ts} min={10} max={64} onChange={(value) => setCardStyle("ts", value)} />
              <Seg label="Weight" value={String(panelValue.tw)} options={[["400", "Light"], ["500", "Mid"], ["700", "Bold"]]} onChange={(value) => setCardStyle("tw", Number(value))} />
              <div className="row"><span>Color</span><input type="color" aria-label="Text color" value={panelValue.tc} onChange={(event) => setCardStyle("tc", event.target.value)} /></div>
              <Seg label="Align" value={panelValue.ta} options={[["left", "Left"], ["center", "Mid"], ["right", "Right"]]} onChange={(value) => setCardStyle("ta", value)} />
              <Seg label="Position" value={panelValue.tp} options={[["start", "Top"], ["center", "Mid"], ["end", "Low"]]} onChange={(value) => setCardStyle("tp", value)} />
              <Seg label="Behind" value={panelValue.tb} options={[["none", "None"], ["fade", "Fade"], ["blur", "Blur"], ["solid", "Dark"], ["light", "Light"]]} onChange={(value) => setCardStyle("tb", value)} />
              <Seg label="Case" value={panelValue.tcase} options={[["none", "Aa"], ["uppercase", "AA"], ["lowercase", "aa"]]} onChange={(value) => setCardStyle("tcase", value)} />
              <button className="more" type="button" onClick={() => setMore((value) => !value)}>{more ? "Less" : "More"}</button>
              {more && (
                <>
                  <label className="field">More fonts
                    <select value={panelValue.font} onChange={(event) => setCardStyle("font", event.target.value)}>
                      {MORE_FONTS.map((name) => <option key={name}>{name}</option>)}
                    </select>
                  </label>
                  <Range label="Spacing" value={panelValue.tracking} min={-2} max={12} step={0.2} onChange={(value) => setCardStyle("tracking", value)} />
                  <Range label="Line height" value={panelValue.leading} min={0.8} max={2} step={0.05} onChange={(value) => setCardStyle("leading", value)} />
                </>
              )}
            </>
          )}
          {tab === "Edit" && selectedCard && (
            <>
              <label className="field">Title<textarea aria-label="Title" value={String(selectedCard.edit.title ?? selectedCard.title)} onChange={(event) => editCard(selectedCard.id, "title", event.target.value)} /></label>
              <label className="field">Source line<input aria-label="Source line" value={String(selectedCard.edit.by ?? "")} placeholder={[selectedCard.by, hostOf(val(selectedCard, "url"))].filter(Boolean).join(" · ")} onChange={(event) => editCard(selectedCard.id, "by", event.target.value)} /></label>
              <label className="field">Link<input aria-label="Link" value={String(selectedCard.edit.url ?? selectedCard.url)} onChange={(event) => editCard(selectedCard.id, "url", event.target.value)} /></label>
              <label className="wide">Replace image<input type="file" accept="image/png,image/jpeg,image/webp,image/avif" hidden onChange={(event) => void replaceImage(selectedCard.id, event.target.files?.[0])} /></label>
              <Seg label="Shape" value={String(selectedCard.edit.shape ?? 0)} options={[["0", "Auto"], ["1", "1:1"], ["0.75", "3:4"], ["1.6", "16:10"]]} onChange={(value) => editCard(selectedCard.id, "shape", Number(value) || undefined)} />
              <Range label="Zoom" value={Number(selectedCard.edit.zoom ?? 1)} min={1} max={3} step={0.05} onChange={(value) => editCard(selectedCard.id, "zoom", value)} />
              <Range label="Move across" value={Number(selectedCard.edit.px ?? 50)} min={0} max={100} onChange={(value) => editCard(selectedCard.id, "px", value)} />
              <Range label="Move down" value={Number(selectedCard.edit.py ?? 50)} min={0} max={100} onChange={(value) => editCard(selectedCard.id, "py", value)} />
              <div className="acts">
                <button type="button" onClick={() => moveCard(selectedCard.id, -1)}>Earlier</button>
                <button type="button" onClick={() => moveCard(selectedCard.id, 1)}>Later</button>
                <button type="button" onClick={() => { pushHistory(); setCards((prev) => prev.map((card) => card.id === selectedCard.id ? { ...card, hidden: true } : card)); setSelected(null); }}>Hide</button>
              </div>
              <div className="acts">
                <button type="button" onClick={() => { pushHistory(); setCards((prev) => prev.map((card) => card.id === selectedCard.id ? { ...card, edit: {}, over: {} } : card)); }}>Reset card</button>
                <a href={/^https?:/.test(val(selectedCard, "url")) ? val(selectedCard, "url") : "#"} target="_blank" rel="noopener noreferrer">Open source</a>
              </div>
            </>
          )}
          {tab === "Page" && (
            <>
              <Range label="Card size" value={design.size} min={110} max={420} onChange={(value) => applyDesign({ size: value })} />
              <Range label="Gap" value={design.gap} min={0} max={48} onChange={(value) => applyDesign({ gap: value })} />
              {D3.has(design.layout) && <Range label="Speed" value={design.speed} min={0} max={4} step={0.1} onChange={(value) => applyDesign({ speed: value })} />}
              <label className="field">Page title<input aria-label="Page title" defaultValue={query} onBlur={(event) => void fetch(`/api/pages/${pageId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ pageTitle: event.target.value }) })} /></label>
              <button className="wide" type="button" onClick={() => openSheet("link")}>Add a link card</button>
              <button className="wide" type="button" onClick={() => openSheet("image")}>Add an image card</button>
              <div>
                <p className="more">Sources</p>
                {sources.length ? sources.map((source) => <p key={source.id}>{source.input || source.sourceType}</p>) : <p>{query}</p>}
                <button className="wide" type="button" onClick={() => void search()}>Search these sources again</button>
              </div>
              {cards.some((card) => card.hidden) && (
                <button className="wide" type="button" onClick={() => { pushHistory(); setCards((prev) => prev.map((card) => ({ ...card, hidden: false }))); }}>
                  Show {cards.filter((card) => card.hidden).length} hidden
                </button>
              )}
            </>
          )}
        </div>
      )}
      {!published && (
        <Sheet open={sheet !== null} label={lastSheet ? SHEET_LABEL[lastSheet] : "DXICA"} onClose={() => setSheet(null)}>
          {lastSheet === "upgrade" && (
            <>
              <h2>A page that updates itself</h2>
              <div className="seg">
                {([["month", "Monthly"], ["year", "Yearly, save $24"]] as const).map(([id, name]) => (
                  <button key={id} type="button" aria-pressed={interval === id} onClick={() => setBillInterval(id)}>{name}</button>
                ))}
              </div>
              <div className="price"><b>{interval === "month" ? "$12" : "$120"}</b><span>{interval === "month" ? "a month" : "a year"}</span></div>
              <ul>
                <li>New results arrive by themselves</li>
                <li>Your own domain</li>
                <li>No DXICA badge</li>
              </ul>
              {error && <p className="err" role="alert">{error}</p>}
              <button className="cta" type="button" disabled={busy} onClick={() => { setBusy(true); void upgrade(interval).finally(() => setBusy(false)); }}>Upgrade</button>
            </>
          )}
          {lastSheet === "billing" && (
            <>
              <h2>Self-updating is on</h2>
              <p>New results arrive in your style. Manage your plan and domain in settings.</p>
              <Link className="cta" href="/settings">Open settings</Link>
            </>
          )}
          {lastSheet === "publish" && (
            <form onSubmit={(event) => { event.preventDefault(); void publish(); }}>
              <h2>Put it online</h2>
              <p>Free. Your styling comes with you.</p>
              <label className="field">Page name<span className="addr">{window.location.host}/<input required autoComplete="off" autoCapitalize="none" value={handle} onChange={(event) => setHandle(event.target.value.toLowerCase())} /></span></label>
              <label className="field">Email<input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
              <label className="field">Password<input required type="password" minLength={8} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
              <label className="check"><input type="checkbox" checked={rights} onChange={(event) => setRights(event.target.checked)} /> I have the right to publish this page</label>
              {error && <p className="err" role="alert">{error}</p>}
              <button className="cta" type="submit" disabled={busy || !rights}>{busy ? "Publishing" : "Publish"}</button>
            </form>
          )}
          {(lastSheet === "link" || lastSheet === "image") && (
            <form onSubmit={(event) => { event.preventDefault(); void addCard(lastSheet); }}>
              <h2>{lastSheet === "link" ? "Add a link" : "Add an image"}</h2>
              <label className="field">{lastSheet === "link" ? "Link" : "Image link"}<input required type="url" pattern="https?://.+" placeholder="https://" value={newUrl} onChange={(event) => setNewUrl(event.target.value)} /></label>
              <label className="field">Title<input value={newTitle} onChange={(event) => setNewTitle(event.target.value)} /></label>
              {error && <p className="err" role="alert">{error}</p>}
              <button className="cta" type="submit" disabled={busy}>Add card</button>
            </form>
          )}
        </Sheet>
      )}
      {published?.showBadge && <a className="made" href={published.appUrl ?? "/"}>Made with DXICA</a>}
      {published?.report && <a className="report" href={`/remove?page=${encodeURIComponent(published.page.handle ?? "")}`}>Report</a>}
    </>
  );

  function editCard(id: string, key: string, value: unknown) {
    pushHistory();
    setCards((prev) => prev.map((card) => (card.id === id ? { ...card, edit: { ...card.edit, [key]: value } } : card)));
  }
  function moveCard(id: string, dir: number) {
    pushHistory();
    setCards((prev) => {
      const vis = prev.filter((card) => !card.hidden);
      const i = vis.findIndex((card) => card.id === id);
      const swap = vis[i + dir];
      if (!swap) return prev;
      const next = [...prev];
      const a = next.findIndex((card) => card.id === id);
      const b = next.findIndex((card) => card.id === swap.id);
      [next[a], next[b]] = [next[b]!, next[a]!];
      return next;
    });
  }
  async function replaceImage(id: string, file?: File) {
    if (!file) return;
    const form = new FormData();
    form.set("file", file);
    const res = await fetch("/api/upload", { method: "POST", body: form });
    const data = (await res.json()) as { url?: string };
    if (data.url) editCard(id, "img", data.url);
  }
  async function addCard(kind: "link" | "image") {
    const url = newUrl.trim();
    const title = newTitle.trim() || url;
    if (!pageIdRef.current || !/^https?:\/\//.test(url)) return;
    setBusy(true);
    pushHistory();
    const res = await fetch(`/api/pages/${pageIdRef.current}/items`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, title, img: kind === "image" ? url : "" }),
    });
    setBusy(false);
    const bundle = (await res.json().catch(() => ({}))) as Bundle;
    if (!res.ok || !bundle.items) {
      setError("Could not add that card. Check the link.");
      return;
    }
    setCards(cardsFromBundle(bundle));
    setNewUrl("");
    setNewTitle("");
    setSheet(null);
  }
}

const SHEET_LABEL: Record<SheetName, string> = { publish: "Publish", upgrade: "Upgrade", billing: "Self-updating", link: "Add a link", image: "Add an image" };

function Range({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void }) {
  return (
    <div className="row">
      <span>{label}</span>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </div>
  );
}

function Seg({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (value: string) => void }) {
  return (
    <div className="row">
      <span>{label}</span>
      <div className="seg">
        {options.map(([key, name]) => (
          <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)}>{name}</button>
        ))}
      </div>
    </div>
  );
}

function relative(iso: string) {
  const hours = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 3600000));
  return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
}
