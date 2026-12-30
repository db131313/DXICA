import type { SlotStyles } from "./types";

export type Theme = {
  id: string;
  name: string;
  layout: string;
  fonts: string[];
  slots: Record<string, SlotStyles>;
};

function theme(
  id: string,
  name: string,
  layout: string,
  fonts: string[],
  colors: { bg: string; fg: string; accent: string; card: string; muted: string },
  extras: Record<string, SlotStyles> = {},
): Theme {
  const slots: Record<string, SlotStyles> = {
    "page.background": { base: { background: colors.bg, color: colors.fg } },
    "page.container": { base: { width: "100%", maxWidth: "100%", padding: 32, margin: 0 } },
    "page.name": { base: { fontFamily: fonts[0], fontSize: 48, fontWeight: 700, color: colors.fg, letterSpacing: "-0.03em" } },
    "page.bio": { base: { fontFamily: fonts[1] ?? fonts[0], fontSize: 16, color: colors.muted, lineHeight: 1.5 } },
    "page.avatar": { base: { width: 88, height: 88, shape: "circle", objectFit: "cover" } },
    "page.footer": { base: { fontSize: 12, color: colors.muted } },
    "item.frame": { base: { background: colors.card, borderRadius: 12, padding: 0, overflow: "hidden" } },
    "item.title": { base: { fontFamily: fonts[0], fontSize: 18, fontWeight: 600, color: colors.fg, padding: 12 } },
    "item.text": { base: { fontFamily: fonts[1] ?? fonts[0], fontSize: 14, color: colors.muted, padding: "0 12px 12px", lineClamp: 3 } },
    "item.media": { base: { width: "100%", aspectRatio: "4 / 3", objectFit: "cover" } },
    "feed.frame": { base: { gap: 16 } },
  };
  for (const [key, value] of Object.entries(extras)) {
    slots[key] = {
      ...slots[key],
      ...value,
      base: { ...(slots[key]?.base ?? {}), ...(value.base ?? {}) },
    };
  }
  return { id, name, layout, fonts, slots };
}

export const THEMES: Theme[] = [
  theme("swiss", "Swiss editorial", "magazine", ["Inter", "Source Serif 4"], { bg: "#f4f1ea", fg: "#111111", accent: "#d7261e", card: "#ffffff", muted: "#5c584f" }, {
    "page.name": { base: { fontFamily: "Inter", fontSize: 64, fontWeight: 700, letterSpacing: "-0.06em", textTransform: "uppercase" } },
    "item.frame": { base: { background: "#ffffff", borderRadius: 0, borderWidth: 1, borderStyle: "solid", borderColor: "#111111" } },
  }),
  theme("brutalist", "Brutalist", "grid", ["Archivo Black", "IBM Plex Mono"], { bg: "#f2ff00", fg: "#000000", accent: "#000000", card: "#ffffff", muted: "#222222" }, {
    "item.frame": { base: { background: "#ffffff", borderRadius: 0, borderWidth: 4, borderStyle: "solid", borderColor: "#000000", boxShadow: "8px 8px 0 #000" } },
    "page.name": { base: { fontFamily: "Archivo Black", fontSize: 56, textTransform: "uppercase" } },
  }),
  theme("pastel", "Soft pastel", "masonry", ["Nunito", "Fraunces"], { bg: "#f8eef4", fg: "#3b2a36", accent: "#e7a1c2", card: "#fffafc", muted: "#7a6270" }, {
    "item.frame": { base: { background: "#fffafc", borderRadius: 28, boxShadow: "0 10px 30px rgba(180,120,150,0.18)" } },
    "page.avatar": { base: { shape: "squircle", width: 96, height: 96 } },
  }),
  theme("terminal", "Terminal", "list", ["IBM Plex Mono", "Space Mono"], { bg: "#07140c", fg: "#b8f5c5", accent: "#3dff7a", card: "#0c1f14", muted: "#7dbe8c" }, {
    "item.frame": { base: { background: "#0c1f14", borderRadius: 0, borderWidth: 1, borderStyle: "solid", borderColor: "#1f5a33" } },
    "page.name": { base: { fontFamily: "IBM Plex Mono", fontSize: 28, color: "#3dff7a" } },
  }),
  theme("zine", "Zine collage", "bento", ["Anton", "Courier New"], { bg: "#efe6d6", fg: "#1a120c", accent: "#ff4d2e", card: "#fffdf8", muted: "#5a4638" }, {
    "item.frame": { base: { background: "#fffdf8", borderRadius: 0, transform: "rotate(-1.2deg)", boxShadow: "4px 6px 0 rgba(0,0,0,0.15)" } },
    "page.background": { base: { background: "#efe6d6", backgroundImage: "radial-gradient(#00000022 1px, transparent 1px)", color: "#1a120c" } },
  }),
  theme("luxury", "Luxury serif", "magazine", ["Cormorant Garamond", "Outfit"], { bg: "#14110e", fg: "#f3eadc", accent: "#c6a36a", card: "#1c1814", muted: "#b7aa98" }, {
    "page.name": { base: { fontFamily: "Cormorant Garamond", fontSize: 68, fontWeight: 500, letterSpacing: "0.04em" } },
    "item.frame": { base: { background: "#1c1814", borderRadius: 2, borderWidth: 1, borderStyle: "solid", borderColor: "#c6a36a55" } },
  }),
  theme("y2k", "Y2K chrome", "coverflow", ["Syne", "Space Grotesk"], { bg: "#c5d0ea", fg: "#101428", accent: "#6d5cff", card: "#eef2ff", muted: "#3c4468" }, {
    "page.background": { base: { background: "linear-gradient(125deg,#f8fbff 0%,#9aafd8 28%,#efe7ff 52%,#c5d4f4 74%,#f7f9ff 100%)", color: "#101428" } },
    "page.name": { base: { fontFamily: "Syne", fontSize: 64, fontWeight: 700, letterSpacing: "-0.04em", color: "#101428", textShadow: "0 1px 0 #ffffff, 0 10px 20px rgba(40,50,90,.35)" } },
    "item.frame": { base: { background: "linear-gradient(180deg,#ffffff 0%,#d5def6 46%,#f4f7ff 100%)", borderRadius: 32, borderWidth: 3, borderStyle: "solid", borderColor: "#f8fbff", boxShadow: "inset 0 2px 0 #ffffff, inset 0 -12px 20px rgba(80,100,180,.2), 0 18px 34px rgba(40,50,90,.28)" } },
    "item.media": { base: { width: "100%", aspectRatio: "16 / 10", objectFit: "cover" } },
    "item.button": { base: { background: "linear-gradient(180deg,#ffffff,#c9d3f5)", borderRadius: 999, padding: "6px 12px", color: "#101428" } },
    "item.title": { base: { fontFamily: "Syne", fontSize: 22, fontWeight: 700, color: "#101428", padding: 12 } },
  }),
  theme("gallery", "Gallery white", "masonry", ["Helvetica Neue", "Inter"], { bg: "#ffffff", fg: "#111111", accent: "#111111", card: "#ffffff", muted: "#666666" }, {
    "item.frame": { base: { background: "transparent", borderRadius: 0, padding: 0 } },
    "item.title": { base: { fontFamily: "Inter", fontSize: 13, fontWeight: 500, letterSpacing: "0.08em", textTransform: "uppercase", padding: "10px 0" } },
    "page.container": { base: { width: "100%", maxWidth: "100%", padding: 48 } },
  }),
  theme("newspaper", "Newspaper", "magazine", ["Newsreader", "Libre Franklin"], { bg: "#f7f3ea", fg: "#1b1a17", accent: "#1b1a17", card: "#f7f3ea", muted: "#4a463e" }, {
    "page.name": { base: { fontFamily: "Newsreader", fontSize: 72, fontWeight: 700 } },
    "item.frame": { base: { background: "transparent", borderRadius: 0, borderWidth: 0 } },
    "item.title": { base: { fontFamily: "Newsreader", fontSize: 28, fontWeight: 700, padding: "8px 0" } },
  }),
  theme("neon", "Neon night", "grid", ["Outfit", "Space Grotesk"], { bg: "#070714", fg: "#f4f1ff", accent: "#ff2bd6", card: "#101024", muted: "#a9a4c7" }, {
    "item.frame": { base: { background: "#101024", borderRadius: 16, boxShadow: "0 0 24px #ff2bd655" }, hover: { boxShadow: "0 0 36px #2bfff2" } },
    "page.name": { base: { fontFamily: "Outfit", color: "#2bfff2", textShadow: "0 0 18px #2bfff2" } },
  }),
  theme("organic", "Organic paper", "list", ["Fraunces", "Karla"], { bg: "#f3efe4", fg: "#2c3328", accent: "#6b7f4a", card: "#fbf8f1", muted: "#66705c" }, {
    "page.avatar": { base: { shape: "blob", width: 104, height: 104 } },
    "item.frame": { base: { background: "#fbf8f1", borderRadius: 18, boxShadow: "0 1px 0 #d9d1bf" } },
    "page.background": { base: { background: "#f3efe4", backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='80' height='80'%3E%3Cfilter id='n'%3E%3CfeTurbulence baseFrequency='0.8'/%3E%3C/filter%3E%3Crect width='80' height='80' filter='url(%23n)' opacity='0.08'/%3E%3C/svg%3E\")" } },
  }),
  theme("sport", "Sport poster", "bento", ["Bebas Neue", "Barlow Condensed"], { bg: "#0b1d4a", fg: "#ffffff", accent: "#ffcc00", card: "#12306e", muted: "#d5def5" }, {
    "page.name": { base: { fontFamily: "Bebas Neue", fontSize: 84, letterSpacing: "0.04em", color: "#ffcc00" } },
    "item.frame": { base: { background: "#12306e", borderRadius: 0, borderWidth: 0 } },
    "item.title": { base: { fontFamily: "Bebas Neue", fontSize: 28, letterSpacing: "0.06em", color: "#ffffff", padding: 12 } },
  }),
];

export function themeById(id: string): Theme {
  return THEMES.find((entry) => entry.id === id) ?? THEMES[0]!;
}

export function shuffleTheme(seed = Date.now(), locks: string[] = []): Theme {
  const rand = mulberry(seed);
  const base = THEMES[Math.floor(rand() * THEMES.length)]!;
  if (locks.includes("theme")) return base;
  const hue = Math.floor(rand() * 360);
  const bg = locks.includes("color") ? String(base.slots["page.background"]?.base?.background ?? "#f4f1ea") : `hsl(${hue} 28% 94%)`;
  const fg = locks.includes("color") ? String(base.slots["page.name"]?.base?.color ?? "#111") : `hsl(${hue} 30% 12%)`;
  const layout = locks.includes("layout") ? base.layout : ["grid", "masonry", "bento", "magazine", "list"][Math.floor(rand() * 5)]!;
  return theme(
    `shuffle-${seed}`,
    "Shuffle",
    layout,
    locks.includes("type") ? base.fonts : [base.fonts[0] ?? "Inter", "Inter"],
    { bg, fg, accent: `hsl(${(hue + 40) % 360} 70% 42%)`, card: "#ffffff", muted: `hsl(${hue} 12% 38%)` },
  );
}

function mulberry(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
