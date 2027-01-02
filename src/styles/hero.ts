/** The optional section at the top of a page. It is saved inside the page's design, so it needs no database change. */
export const HERO_STYLES = ["center", "left", "split", "corner", "poster", "ticker"] as const;
export const HERO_FX = ["none", "gradient", "shine", "outline", "glow", "photo"] as const;
export const HERO_ENTER = ["none", "rise", "blur", "words"] as const;
export const HERO_EDGES = ["none", "fade", "curve", "slant"] as const;
export const HERO_MAX = { buttons: 3, links: 8 };

export type HeroButton = { label: string; url: string };
export type Hero = {
  on: boolean;
  style: (typeof HERO_STYLES)[number];
  /** Above the cards, or floating over them. */
  place: "above" | "over";
  /** Least height, as a share of the screen. */
  height: number;
  kicker: string;
  title: string;
  text: string;
  photo: string;
  photoSize: number;
  photoShape: "circle" | "soft" | "square";
  buttons: HeroButton[];
  links: string[];
  font: string;
  ts: number;
  tw: number;
  tc: string;
  tcase: "none" | "uppercase" | "lowercase";
  tracking: number;
  leading: number;
  /** Size of the words under the title. */
  xs: number;
  align: "left" | "center" | "right";
  pos: "start" | "center" | "end";
  fx: (typeof HERO_FX)[number];
  hue: number;
  enter: (typeof HERO_ENTER)[number];
  speed: number;
  bs: "solid" | "line" | "glass";
  br: number;
  bc: string;
  back: "none" | "color" | "fx" | "image";
  bg: string;
  bgFx: string;
  bgHue: number;
  bgImage: string;
  px: number;
  py: number;
  dark: number;
  blur: number;
  zoom: boolean;
  edge: (typeof HERO_EDGES)[number];
};

export const defaultHero = (): Hero => ({
  on: false, style: "center", place: "above", height: 46, kicker: "", title: "", text: "",
  photo: "", photoSize: 96, photoShape: "circle", buttons: [], links: [],
  font: "Sans", ts: 84, tw: 700, tc: "#ffffff", tcase: "none", tracking: -2, leading: 1, xs: 18,
  align: "center", pos: "center", fx: "none", hue: 265, enter: "rise", speed: 1,
  bs: "solid", br: 24, bc: "#ffffff",
  back: "none", bg: "#1d2bd8", bgFx: "aurora", bgHue: 265, bgImage: "", px: 50, py: 50, dark: 45, blur: 0, zoom: false, edge: "none",
});

/** What choosing a style also sets. Words, pictures and colors stay as they are. */
export const HERO_PRESETS: Record<Hero["style"], Partial<Hero>> = {
  center: { align: "center", pos: "center", height: 46, ts: 84, leading: 1 },
  left: { align: "left", pos: "center", height: 46, ts: 84, leading: 1 },
  split: { align: "left", pos: "center", height: 62, ts: 72, leading: 1, photoShape: "soft", photoSize: 320 },
  corner: { align: "left", pos: "end", height: 88, ts: 120, leading: 0.92 },
  poster: { align: "left", pos: "end", height: 46, leading: 0.9 },
  ticker: { align: "center", pos: "center", height: 40, ts: 150, leading: 1.05 },
};

const pick = <T extends string>(value: unknown, all: readonly T[], or: T): T => ((all as readonly unknown[]).includes(value) ? (value as T) : or);
const picture = (value: unknown) => (typeof value === "string" && value.length < 2000 && (/^https?:\/\/[^\s"'\\]+$/.test(value) || /^\/api\/uploads\/[\w.-]+$/.test(value)) ? value : "");

/** `lists` holds the fonts and moving backgrounds of the app, passed in so this file does not depend on the registry. */
export function sanitizeHero(input: unknown, lists: { fonts: readonly string[]; fx: readonly string[] }): Hero {
  const base = defaultHero();
  if (!input || typeof input !== "object") return base;
  const raw = input as Record<string, unknown>;
  const num = (key: keyof Hero, min: number, max: number) => {
    const value = raw[key];
    return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : (base[key] as number);
  };
  const words = (value: unknown, max: number) => (typeof value === "string" ? value.slice(0, max) : "");
  const color = (key: "tc" | "bc") => (typeof raw[key] === "string" && /^#[0-9a-f]{6}$/i.test(raw[key]) ? raw[key] : base[key]);
  return {
    on: raw.on === true,
    style: pick(raw.style, HERO_STYLES, base.style),
    place: pick(raw.place, ["above", "over"], base.place),
    height: num("height", 20, 100),
    kicker: words(raw.kicker, 120),
    title: words(raw.title, 160),
    text: words(raw.text, 600),
    photo: picture(raw.photo),
    photoSize: num("photoSize", 40, 480),
    photoShape: pick(raw.photoShape, ["circle", "soft", "square"], base.photoShape),
    buttons: (Array.isArray(raw.buttons) ? raw.buttons : []).slice(0, HERO_MAX.buttons).map((row: Partial<HeroButton> | null) => ({ label: words(row?.label, 60), url: words(row?.url, 1000) })),
    links: (Array.isArray(raw.links) ? raw.links : []).slice(0, HERO_MAX.links).map((row) => words(row, 1000)),
    font: pick(raw.font, lists.fonts, base.font),
    ts: num("ts", 24, 260),
    tw: num("tw", 300, 900),
    tc: color("tc"),
    tcase: pick(raw.tcase, ["none", "uppercase", "lowercase"], base.tcase),
    tracking: num("tracking", -8, 20),
    leading: num("leading", 0.7, 1.6),
    xs: num("xs", 12, 40),
    align: pick(raw.align, ["left", "center", "right"], base.align),
    pos: pick(raw.pos, ["start", "center", "end"], base.pos),
    fx: pick(raw.fx, HERO_FX, base.fx),
    hue: num("hue", 0, 360),
    enter: pick(raw.enter, HERO_ENTER, base.enter),
    speed: num("speed", 0, 4),
    bs: pick(raw.bs, ["solid", "line", "glass"], base.bs),
    br: num("br", 0, 30),
    bc: color("bc"),
    back: pick(raw.back, ["none", "color", "fx", "image"], base.back),
    bg: typeof raw.bg === "string" && raw.bg.length < 400 && !/url\s*\(|expression|javascript:/i.test(raw.bg) ? raw.bg : base.bg,
    bgFx: pick(raw.bgFx, lists.fx.filter(Boolean), base.bgFx),
    bgHue: num("bgHue", 0, 360),
    bgImage: picture(raw.bgImage),
    px: num("px", 0, 100),
    py: num("py", 0, 100),
    dark: num("dark", 0, 95),
    blur: num("blur", 0, 40),
    zoom: raw.zoom === true,
    edge: pick(raw.edge, HERO_EDGES, base.edge),
  };
}

/** Turns what someone typed into a link that is safe to put on a page. Anything that is not a web, mail or phone link gives "". */
export function safeLink(value: string): string {
  const text = value.trim();
  if (!text) return "";
  if (/^tel:[+\d\s().-]+$/i.test(text)) return text;
  if (/^(mailto:)?[^\s@/:]+@[^\s@/:]+\.[a-z]{2,}$/i.test(text)) return text.toLowerCase().startsWith("mailto:") ? text : `mailto:${text}`;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) && !/^[\w.-]+\.[a-z]{2,}:\d/i.test(text) ? text : `https://${text}`);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") ? url.href : "";
  } catch {
    return "";
  }
}

/** Black or white, whichever reads better on a color. */
export function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
  return (r * 299 + g * 587 + b * 114) / 1000 > 140 ? "#0c0c0d" : "#ffffff";
}

/** Splits a title into lines of about the same length, for the poster style. */
export function posterLines(title: string): string[] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  const count = Math.min(words.length, Math.ceil(title.trim().length / 15));
  if (count < 2) return [words.join(" ")];
  const goal = title.trim().length / count;
  const lines: string[] = [];
  for (const word of words) {
    const last = lines.at(-1);
    if (last !== undefined && (last.length + word.length / 2 <= goal || lines.length === count)) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}
