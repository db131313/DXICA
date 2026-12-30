"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BGS, CARD_KEYS, MORE_FONTS, TEXT_KEYS, TONES, cardCss, defaultDesign, fontStack, sanitizeDesign, type LayoutId, type PageDesign } from "@/styles/registry";
import { HANDLE_PLATFORMS } from "@/search/query";
import { cardsFromBundle, designFromBundle, type Bundle, type EditorCard } from "./cards";
import { D3, ICONS, LIVE, LOOKS, NAMES, layoutCards, type Place } from "./layouts";

type Tile = EditorCard & {
  at: Place;
  to: Place | null;
  settled: boolean;
  w: number;
  h: number;
  op: number;
};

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
}: {
  published?: Bundle & { appUrl?: string; showBadge?: boolean; report?: boolean };
  initial?: Bundle;
}) {
  const router = useRouter();
  const saved = published ?? initial;
  const [query, setQuery] = useState(saved?.page.query || saved?.page.keywords || "");
  const [on, setOn] = useState(Boolean(saved));
  const [design, setDesign] = useState<PageDesign>(() => (saved ? designFromBundle(saved, defaultDesign()) : defaultDesign()));
  const [cards, setCards] = useState<EditorCard[]>(() => (saved ? cardsFromBundle(saved) : []));
  const [pageId, setPageId] = useState(saved?.page.id ?? "");
  const [status, setStatus] = useState(initial?.page.searchMessage ?? "");
  const [styling, setStyling] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [scope, setScope] = useState<"one" | "all">("one");
  const [tab, setTab] = useState("Card");
  const [more, setMore] = useState(false);
  const [sheet, setSheet] = useState<null | "publish" | "upgrade" | "billing">(null);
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
  const cam = useRef({ yaw: 0, pitch: -8, vy: 0, vp: 0, t: 0, pos: 0, target: 0 });
  const drag = useRef<{ x: number; y: number; sx: number; sy: number } | null>(null);
  const moved = useRef(false);
  const lookIndex = useRef(0);
  const pageIdRef = useRef(pageId);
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

  const persist = useCallback(async (nextDesign: PageDesign, nextCards: EditorCard[], styleTouched: boolean) => {
    if (!pageIdRef.current || published) return;
    await fetch(`/api/pages/${pageIdRef.current}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        design: nextDesign,
        pageTitle: nextDesign.layout ? undefined : undefined,
        styleTouched,
        cardOrder: nextCards.map((card) => card.id),
        cards: nextCards.map((card, index) => ({
          id: card.id,
          hidden: card.hidden,
          sortOrder: index,
          overrides: card.edit,
          styleOverrides: card.over,
        })),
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
    const bg = design.bgImage ? `url("${design.bgImage}") center/cover` : design.bgPattern === "dots" ? `${design.bg} radial-gradient(#ffffff22 1px, transparent 1px) 0 0/18px 18px` : design.bg;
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
        settled: prev?.settled ?? !LIVE.has(design.layout),
        w: prev?.w ?? 0,
        h: prev?.h ?? 0,
        op: prev?.op ?? 0,
      };
    });
    tilesRef.current = tiles;
    dirtyRef.current = true;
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
        if (!drag.current && !still && !selected) {
          cam.current.t += dt * d.speed;
          cam.current.yaw += dt * 9 * d.speed;
        }
        cam.current.yaw += cam.current.vy;
        cam.current.pitch = Math.max(-50, Math.min(50, cam.current.pitch + cam.current.vp));
        cam.current.vy *= 0.94;
        cam.current.vp *= 0.9;
        if (d.layout === "deck" && !drag.current) cam.current.target = Math.round(cam.current.target);
        cam.current.pos += (cam.current.target - cam.current.pos) * (still ? 1 : 0.1);
      }
      if (dirtyRef.current || LIVE.has(d.layout) || tiles.some((tile) => !tile.to)) {
        const goal = layoutCards(d.layout, tiles.map((tile) => ({ ar: Number(tile.edit.shape) || Math.max(0.5, Math.min(2.4, tile.ar)), img: val(tile, "img") })), {
          W, H, size: d.size, gap: d.gap, t: cam.current.t, pos: cam.current.pos,
        });
        tiles.forEach((tile, i) => {
          tile.to = goal[i] ?? null;
        });
        view.style.height = d3 ? "" : `${Math.max((goal.height ?? 0) + 110, H)}px`;
        if (LIVE.has(d.layout)) dirtyRef.current = true;
      }
      if (d3) {
        const push = tiles[0]?.to?.push || 0;
        const hx = d.layout === "helix" ? Math.sin(cam.current.t * 0.25) * H * 0.35 : 0;
        stage.style.transform =
          d.layout === "swell"
            ? `rotateX(${38 + cam.current.pitch * 0.4}deg) rotateZ(${-14 + Math.sin(cam.current.t * 0.12) * 6}deg)`
            : LIVE.has(d.layout)
              ? `rotateY(${d.layout === "tunnel" ? Math.sin(cam.current.t * 0.3) * 5 : 0}deg)`
              : `translateY(${hx}px) translateZ(${-push}px) rotateX(${cam.current.pitch}deg) rotateY(${cam.current.yaw}deg)`;
      } else if (stage.style.transform) stage.style.transform = "";
      if (!dirtyRef.current) return;
      let moving = false;
      const k = still ? 1 : 1 - Math.exp(-dt * 7);
      for (const tile of tilesRef.current) {
        const el = tileElsRef.current.get(tile.id);
        if (tile.hidden || !tile.to || !el) continue;
        const c = tile.at;
        const jump = Boolean(tile.to.jump && Math.abs(tile.to.z - c.z) > 700);
        for (const p of ["x", "y", "z", "rx", "ry", "w", "h", "o"] as const) {
          let delta = tile.to[p] - c[p];
          if (p === "ry" && Math.abs(delta) > 180) {
            c.ry += Math.round(delta / 360) * 360;
            delta = tile.to[p] - c[p];
          }
          if (jump || Math.abs(delta) < 0.02) c[p] = tile.to[p];
          else {
            c[p] += delta * (LIVE.has(d.layout) && tile.settled ? 1 : k);
            moving = true;
          }
        }
        el.style.transform = `translate3d(${c.x - c.w / 2}px,${c.y - c.h / 2}px,${c.z}px) rotateY(${c.ry}deg) rotateX(${c.rx + d.tilt}deg)`;
        if (tile.w !== c.w || tile.h !== c.h) {
          el.style.width = `${c.w}px`;
          el.style.height = `${c.h}px`;
          tile.w = c.w;
          tile.h = c.h;
        }
        if (tile.op !== c.o) {
          el.style.opacity = String(c.o);
          el.style.visibility = c.o < 0.02 ? "hidden" : "";
          tile.op = c.o;
        }
      }
      dirtyRef.current = moving || LIVE.has(d.layout);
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
            if (next.length === prev.length && next.every((card, index) => card.id === prev[index]?.id && card.img === prev[index]?.img && card.hidden === prev[index]?.hidden)) {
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
    if (!pageId || published || searching) return;
    const timer = setTimeout(() => void persist(design, cards, touched), 400);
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
        setMenuOpen(false);
        setSheet(null);
        setSelected(null);
        setStyling(false);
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
    setStyling(false);
    setSelected(null);
    setMenuOpen(false);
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
    setStyling(false);
    setMenuOpen(false);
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

  function chooseLayout(layout: LayoutId) {
    if (!touched) {
      const look = LOOKS.find((row) => row[0] === layout)?.[1];
      if (look) setDesign((prev) => sanitizeDesign({ ...prev, layout, gap: look.gap, r: look.r, shadow: look.shadow, size: look.size, bw: look.bw }));
      else setDesign((prev) => ({ ...prev, layout }));
    } else setDesign((prev) => ({ ...prev, layout }));
    cam.current = { yaw: 0, pitch: layout === "orbit" ? -12 : -8, vy: 0, vp: 0, t: 0, pos: 0, target: 0 };
    setTimeout(() => {
      tilesRef.current.forEach((tile) => {
        tile.settled = true;
      });
    }, 900);
    setSelected(null);
  }

  function shuffle() {
    pushHistory();
    setTouched(true);
    lookIndex.current = (lookIndex.current + 1 + Math.floor(Math.random() * (LOOKS.length - 1))) % LOOKS.length;
    const [layout, look] = LOOKS[lookIndex.current]!;
    setDesign((prev) => sanitizeDesign({ ...prev, layout, gap: look.gap, r: look.r, tone: look.tone, shadow: look.shadow, bg: BGS[look.bg], bw: look.bw, size: look.size }));
    chooseLayout(layout);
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
      setSheet("publish");
      setError("Publish the page first, then upgrade.");
      return;
    }
    if (data.url) window.location.href = data.url;
    else setError(data.error ?? "Billing is not available.");
  }

  const autoLabel = plan === "pro" && lastRefresh ? `Updated ${relative(lastRefresh)}` : "Self-updating: off";

  return (
    <>
      {!published && !on && <div id="mark">DXICA</div>}
      {!published && on && (
        <button id="mark" type="button" onClick={() => void goHome()}>
          DXICA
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
          {!on && <p id="hint">Turn any search into a page you can style.</p>}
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
          <button className="pill" id="auto" type="button" onClick={() => setSheet(plan === "pro" ? "billing" : "upgrade")}>
            {autoLabel}
          </button>
          <button className="pill dark" id="pub" type="button" onClick={() => setSheet("publish")}>
            Publish
          </button>
        </div>
      )}
      <main
        id="view"
        ref={viewRef}
        onPointerDown={(event) => {
          moved.current = false;
          drag.current = { x: event.clientX, y: event.clientY, sx: event.clientX, sy: event.clientY };
        }}
        onPointerMove={(event) => {
          if (!drag.current) return;
          const dx = event.clientX - drag.current.x;
          const dy = event.clientY - drag.current.y;
          if (Math.hypot(event.clientX - drag.current.sx, event.clientY - drag.current.sy) > 6) moved.current = true;
          if (moved.current && D3.has(design.layout)) {
            cam.current.vy = dx * 0.12;
            cam.current.vp = -dy * 0.06;
            cam.current.target -= dx * 0.012;
            if (design.layout === "tunnel") cam.current.target += dy * 0.02;
            if (design.layout === "swell") cam.current.t -= dx * 0.006;
          }
          drag.current.x = event.clientX;
          drag.current.y = event.clientY;
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest(".front") && !moved.current) {
            setSelected(null);
            setMenuOpen(false);
          }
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
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-cap={String(v.cap ?? design.cap)}
                  data-parts={String(v.parts ?? design.parts)}
                  data-tb={String(v.tb ?? design.tb)}
                  data-tp={String(v.tp ?? design.tp)}
                  aria-label={`${val(card, "title")}, opens ${hostOf(href)}`}
                  onClick={(event) => {
                    if (moved.current) {
                      event.preventDefault();
                      return;
                    }
                    if (styling && !published) {
                      event.preventDefault();
                      setSelected(card.id);
                      setScope("one");
                      setTab("Card");
                    }
                  }}
                >
                  {img ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      alt={val(card, "title")}
                      src={img}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      style={{ ["--px" as string]: `${Number(card.edit.px ?? 50)}%`, ["--py" as string]: `${Number(card.edit.py ?? 50)}%`, ["--zoom" as string]: String(card.edit.zoom ?? 1) }}
                      onError={(event) => {
                        if (card.edit.img) return;
                        (event.currentTarget as HTMLImageElement).style.display = "none";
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
          <button id="layBtn" type="button" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => { setMenuOpen((open) => !open); setSelected(null); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[design.layout]} /></svg>
            Layout
          </button>
          <button id="styleBtn" type="button" aria-pressed={styling} onClick={() => { setStyling((value) => !value); setMenuOpen(false); setSelected(null); setTab("Card"); }}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={STYLE_ICON} /></svg>
            Style
          </button>
          <button type="button" onClick={shuffle}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d={SHUFFLE_ICON} /></svg>
            Shuffle
          </button>
        </nav>
      )}
      {menuOpen && (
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
              <div className="row">
                <span>Background</span>
                <div className="sw">
                  {BGS.map((bg, index) => (
                    <button key={bg} type="button" aria-label={`Background ${index + 1}`} aria-pressed={design.bg === bg} style={{ background: bg }} onClick={() => applyDesign({ bg, bgImage: "" })} />
                  ))}
                </div>
              </div>
              <label className="field">Background image URL<input aria-label="Background image" value={design.bgImage} onChange={(event) => applyDesign({ bgImage: event.target.value })} /></label>
              <Seg label="Pattern" value={design.bgPattern || ""} options={[["", "None"], ["dots", "Dots"], ["grid", "Grid"], ["diagonal", "Lines"]]} onChange={(value) => applyDesign({ bgPattern: value })} />
              <label className="field">Page title<input aria-label="Page title" defaultValue={query} onBlur={(event) => void fetch(`/api/pages/${pageId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ pageTitle: event.target.value }) })} /></label>
              <button className="wide" type="button" onClick={() => void addCard("link")}>Add a link card</button>
              <button className="wide" type="button" onClick={() => void addCard("image")}>Add an image card</button>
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
      {sheet && (
        <div id="sheet" className="panel" role="dialog" aria-modal="true">
          {sheet === "upgrade" && (
            <>
              <h2>Keep this page up to date</h2>
              <p>Right now this page is a snapshot. Self-updating pages find new posts every day and add them in your style, on your own domain.</p>
              <button className="pill dark" type="button" onClick={() => void upgrade("month")}>Upgrade for $12 a month</button>
              <button className="wide" type="button" onClick={() => void upgrade("year")}>Upgrade for $120 a year</button>
            </>
          )}
          {sheet === "billing" && (
            <>
              <h2>Self-updating is on</h2>
              <p>New results arrive in your style. Open settings to manage the plan or your domain.</p>
              <Link className="pill dark" href="/settings">Open settings</Link>
            </>
          )}
          {sheet === "publish" && (
            <>
              <h2>Publish this page</h2>
              <p>Create an account to put it online. Everything you styled comes with you.</p>
              <label className="field">Email<input value={email} onChange={(event) => setEmail(event.target.value)} /></label>
              <label className="field">Password<input type="password" value={password} onChange={(event) => setPassword(event.target.value)} /></label>
              <label className="field">Page name<input value={handle} onChange={(event) => setHandle(event.target.value.toLowerCase())} /></label>
              <label className="field"><input type="checkbox" checked={rights} onChange={(event) => setRights(event.target.checked)} /> I have the right to publish this page</label>
              {error && <p>{error}</p>}
              <button className="pill dark" type="button" onClick={() => void publish()}>Publish</button>
            </>
          )}
        </div>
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
    const url = window.prompt(kind === "link" ? "Link URL" : "Image URL");
    if (!url || !/^https?:\/\//.test(url)) return;
    const title = window.prompt("Title") || url;
    if (!pageIdRef.current) return;
    pushHistory();
    const res = await fetch(`/api/pages/${pageIdRef.current}/items`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, title, img: kind === "image" ? url : "" }),
    });
    const bundle = (await res.json()) as Bundle;
    if (bundle.items) setCards(cardsFromBundle(bundle));
  }
}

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
