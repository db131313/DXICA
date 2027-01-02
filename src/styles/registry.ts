import { defaultHero, sanitizeHero, type Hero } from "./hero";

export const LAYOUTS = ["rows", "grid", "columns", "bento", "orbit", "drum", "helix", "swell", "tunnel", "deck", "galaxy", "vortex", "ribbon", "knot", "cube", "gyro", "bloom", "dome", "cascade", "magnet", "magazine", "scatter", "hive", "drift", "gallery", "arc", "stack", "saturn", "heart", "fountain", "domino", "burst"] as const;
export type LayoutId = (typeof LAYOUTS)[number];

export const TONES = {
  None: "none",
  Mono: "grayscale(1) contrast(1.1)",
  Warm: "sepia(.35) saturate(1.3)",
  Cold: "hue-rotate(-14deg) saturate(.8) brightness(1.05)",
  Vivid: "saturate(1.7) contrast(1.08)",
  Faded: "contrast(.78) brightness(1.14) saturate(.75)",
} as const;

export const BGS = [
  "#0c0c0d",
  "#ffffff",
  "#f3f0e8",
  "#d9e4dd",
  "#e9484a",
  "#1d2bd8",
  "#141414",
  "radial-gradient(circle at 50% 45%,#2b3350,#07080d 70%)",
  "linear-gradient(160deg,#ffb48f,#e65f8e 50%,#5b3fb8)",
  "linear-gradient(180deg,#0b1026,#2a3a7a 55%,#f08a5d)",
  "radial-gradient(circle at 20% 15%,#ff6b4a,#0000 45%),radial-gradient(circle at 85% 80%,#ffb84a,#0000 40%),#4a0f2e",
  "radial-gradient(circle at 80% 10%,#1fd1c1,#0000 45%),radial-gradient(circle at 10% 90%,#2b5bff,#0000 50%),#041a2b",
  "linear-gradient(135deg,#d8ff3e,#5cf2a0)",
  "conic-gradient(from 210deg at 50% 60%,#e9eef5,#8d99ae,#f7f9fc,#5f6b80,#d5dce8,#e9eef5)",
];

/** Moving backgrounds, drawn in CSS by Backdrop. An empty string means a still background. */
export const BG_FX = ["", "aurora", "lava", "silk", "stars", "horizon", "beam", "dots", "rain"] as const;

export const BASE_FONTS = {
  Sans: '"Schibsted Grotesk",sans-serif',
  Serif: '"Instrument Serif",serif',
  Mono: '"Space Mono",monospace',
  Poster: "Anton,sans-serif",
  Hand: "Caveat,cursive",
} as const;

export const MORE_FONTS = [
  "Abril Fatface", "Archivo Black", "Bebas Neue", "Cabin", "Cardo", "Cormorant Garamond", "DM Sans", "DM Serif Display",
  "EB Garamond", "Fira Sans", "Fraunces", "IBM Plex Sans", "IBM Plex Serif", "Inconsolata", "Inter", "Josefin Sans",
  "Karla", "Lato", "Libre Baskerville", "Libre Franklin", "Lora", "Manrope", "Merriweather", "Montserrat",
  "Nunito", "Oswald", "Outfit", "Playfair Display", "Poppins", "PT Serif", "Raleway", "Roboto", "Rubik",
  "Source Sans 3", "Source Serif 4", "Space Grotesk", "Syne", "Work Sans", "Young Serif", "Zilla Slab",
] as const;

export type PageDesign = {
  layout: LayoutId;
  size: number;
  gap: number;
  r: number;
  bw: number;
  bc: string;
  tone: keyof typeof TONES;
  shadow: number;
  bg: string;
  bgImage: string;
  bgPattern: string;
  bgFx: string;
  bgHue: number;
  hover: string;
  speed: number;
  cap: "never" | "hover" | "always";
  parts: "both" | "title" | "source";
  font: string;
  ts: number;
  tw: number;
  tc: string;
  ta: "left" | "center" | "right";
  tp: "start" | "center" | "end";
  tb: "none" | "fade" | "blur" | "solid" | "light";
  tcase: "none" | "uppercase" | "lowercase";
  opacity: number;
  blend: string;
  tilt: number;
  mask: string;
  tracking: number;
  leading: number;
  hero: Hero;
  /** The small icon of the site a card comes from. */
  icon: "on" | "off";
  /** What a click on a card does. */
  open: "link" | "preview";
};

export const LOOK_KEYS = ["r", "bw", "bc", "tone", "shadow", "opacity", "blend", "tilt", "mask", "icon", "open"] as const;
export const TEXT_KEYS = ["cap", "parts", "font", "ts", "tw", "tc", "ta", "tp", "tb", "tcase", "tracking", "leading"] as const;
export const CARD_KEYS = [...LOOK_KEYS, ...TEXT_KEYS];

export function defaultDesign(): PageDesign {
  return {
    layout: "rows",
    size: 220,
    gap: 6,
    r: 0,
    bw: 0,
    bc: "#ffffff",
    tone: "None",
    shadow: 0,
    bg: BGS[0]!,
    bgImage: "",
    bgPattern: "",
    bgFx: "",
    bgHue: 265,
    hover: "zoom",
    speed: 1,
    cap: "never",
    parts: "both",
    font: "Sans",
    ts: 14,
    tw: 500,
    tc: "#ffffff",
    ta: "left",
    tp: "end",
    tb: "fade",
    tcase: "none",
    opacity: 1,
    blend: "normal",
    tilt: 0,
    mask: "none",
    tracking: 0,
    leading: 1.15,
    hero: defaultHero(),
    icon: "on",
    open: "link",
  };
}

export function fontStack(name: string): string {
  if (name in BASE_FONTS) return BASE_FONTS[name as keyof typeof BASE_FONTS];
  if ((MORE_FONTS as readonly string[]).includes(name)) return `"${name}",sans-serif`;
  return BASE_FONTS.Sans;
}

const HERO_LISTS = { fonts: [...Object.keys(BASE_FONTS), ...MORE_FONTS], fx: BG_FX };

export function sanitizeDesign(input: unknown): PageDesign {
  const base = defaultDesign();
  if (!input || typeof input !== "object") return base;
  const raw = input as Record<string, unknown>;
  const next = { ...base };
  if (typeof raw.layout === "string" && (LAYOUTS as readonly string[]).includes(raw.layout)) next.layout = raw.layout as LayoutId;
  const num = (key: keyof PageDesign, min: number, max: number) => {
    const value = raw[key];
    if (typeof value === "number" && Number.isFinite(value)) (next[key] as number) = Math.min(max, Math.max(min, value));
  };
  next.hero = sanitizeHero(raw.hero, HERO_LISTS);
  num("bgHue", 0, 360);
  if (typeof raw.bgFx === "string" && (BG_FX as readonly string[]).includes(raw.bgFx)) next.bgFx = raw.bgFx;
  num("size", 110, 420);
  num("gap", 0, 48);
  num("r", 0, 100);
  num("bw", 0, 16);
  num("shadow", 0, 80);
  num("speed", 0, 4);
  num("ts", 10, 64);
  num("tw", 100, 900);
  num("opacity", 0.1, 1);
  num("tilt", -20, 20);
  num("tracking", -2, 12);
  num("leading", 0.8, 2);
  if (typeof raw.bc === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw.bc)) next.bc = raw.bc;
  if (typeof raw.tc === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(raw.tc)) next.tc = raw.tc;
  if (typeof raw.tone === "string" && raw.tone in TONES) next.tone = raw.tone as PageDesign["tone"];
  if (typeof raw.bg === "string" && raw.bg.length < 400 && !/url\s*\(|expression|javascript:/i.test(raw.bg)) next.bg = raw.bg;
  if (typeof raw.bgImage === "string" && (/^https?:\/\//.test(raw.bgImage) || raw.bgImage.startsWith("/api/uploads/"))) next.bgImage = raw.bgImage;
  if (typeof raw.bgPattern === "string" && ["", "dots", "grid", "diagonal"].includes(raw.bgPattern)) next.bgPattern = raw.bgPattern;
  if (typeof raw.hover === "string" && ["zoom", "none", "lift"].includes(raw.hover)) next.hover = raw.hover;
  if (raw.icon === "on" || raw.icon === "off") next.icon = raw.icon;
  if (raw.open === "link" || raw.open === "preview") next.open = raw.open;
  if (raw.cap === "never" || raw.cap === "hover" || raw.cap === "always") next.cap = raw.cap;
  if (raw.parts === "both" || raw.parts === "title" || raw.parts === "source") next.parts = raw.parts;
  if (typeof raw.font === "string" && (raw.font in BASE_FONTS || (MORE_FONTS as readonly string[]).includes(raw.font))) next.font = raw.font;
  if (raw.ta === "left" || raw.ta === "center" || raw.ta === "right") next.ta = raw.ta;
  if (raw.tp === "start" || raw.tp === "center" || raw.tp === "end") next.tp = raw.tp;
  if (raw.tb === "none" || raw.tb === "fade" || raw.tb === "blur" || raw.tb === "solid" || raw.tb === "light") next.tb = raw.tb;
  if (raw.tcase === "none" || raw.tcase === "uppercase" || raw.tcase === "lowercase") next.tcase = raw.tcase;
  if (typeof raw.blend === "string" && ["normal", "multiply", "screen", "overlay", "darken", "lighten"].includes(raw.blend)) next.blend = raw.blend;
  if (typeof raw.mask === "string" && ["none", "circle", "squircle"].includes(raw.mask)) next.mask = raw.mask;
  return next;
}

export function cardCss(design: PageDesign, over: Record<string, unknown> = {}): Record<string, string> {
  const v = { ...design, ...sanitizeDesign({ ...design, ...over }) };
  return {
    "--r": v.mask === "circle" || v.r >= 100 ? "50%" : v.mask === "squircle" ? "28%" : `${v.r}px`,
    "--bw": `${v.bw}px`,
    "--bc": v.bc,
    "--tone": TONES[v.tone] ?? "none",
    "--sh": v.shadow ? `0 ${v.shadow / 3}px ${v.shadow}px #000000a6` : "none",
    "--ts": `${v.ts}px`,
    "--tw": String(v.tw),
    "--tc": v.tc,
    "--ta": v.ta,
    "--tp": v.tp,
    "--tf": fontStack(v.font),
    "--tcase": v.tcase,
    opacity: String(v.opacity),
    mixBlendMode: v.blend,
    "--tilt": `${v.tilt}deg`,
    letterSpacing: `${v.tracking}px`,
    lineHeight: String(v.leading),
  };
}
