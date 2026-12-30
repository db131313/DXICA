import { safeCssToken, safeCssValue } from "./css-safe";
import type { DesignDoc, SlotStyles, StyleMap } from "./types";

const PROP: Record<string, string> = {
  fontFamily: "font-family",
  fontSize: "font-size",
  fontWeight: "font-weight",
  lineHeight: "line-height",
  letterSpacing: "letter-spacing",
  textTransform: "text-transform",
  textAlign: "text-align",
  lineClamp: "-webkit-line-clamp",
  color: "color",
  background: "background",
  backgroundImage: "background-image",
  padding: "padding",
  margin: "margin",
  marginLeft: "margin-left",
  marginRight: "margin-right",
  gap: "gap",
  width: "width",
  height: "height",
  maxWidth: "max-width",
  aspectRatio: "aspect-ratio",
  objectFit: "object-fit",
  objectPosition: "object-position",
  borderWidth: "border-width",
  borderStyle: "border-style",
  borderColor: "border-color",
  borderRadius: "border-radius",
  boxShadow: "box-shadow",
  opacity: "opacity",
  filter: "filter",
  transform: "transform",
  mixBlendMode: "mix-blend-mode",
  backdropFilter: "backdrop-filter",
};

function decl(map: StyleMap | undefined): string {
  if (!map) return "";
  return Object.entries(map)
    .filter(([, value]) => value !== "" && value !== undefined && value !== null)
    .map(([key, value]) => {
      const safe = safeCssValue(value);
      if (safe === null) return "";
      if (key === "lineClamp") {
        return `display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;-webkit-line-clamp:${safe};`;
      }
      if (key === "gradientText") {
        return `background-image:${safe};-webkit-background-clip:text;background-clip:text;color:transparent;`;
      }
      if (key === "shape" && safe === "circle") return "border-radius:50%;";
      if (key === "shape" && safe === "squircle") return "border-radius:28%;";
      if (key === "shape" && safe === "arch") return "border-radius:50% 50% 8px 8px;";
      if (key === "shape" && safe === "blob") return "border-radius:40% 60% 55% 45%;";
      if (key === "shape" && safe === "ticket") return "clip-path:polygon(0 8%,8% 0,92% 0,100% 8%,100% 92%,92% 100%,8% 100%,0 92%);";
      const css = PROP[key] ?? key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      if (!/^-?[a-z]+(?:-[a-z]+)*$/.test(css)) return "";
      const unitless = typeof value === "number" && !["fontWeight", "opacity", "lineHeight", "zIndex"].includes(key);
      return `${css}:${unitless ? `${safe}px` : safe};`;
    })
    .join("");
}

function merge(base: StyleMap | undefined, extra: StyleMap | undefined): StyleMap {
  return { ...(base ?? {}), ...(extra ?? {}) };
}

export function resolveSlot(
  design: DesignDoc,
  themeSlots: Record<string, SlotStyles>,
  owner: string,
  slot: string,
  blockId?: string,
  mobile = false,
): StyleMap {
  const theme = themeSlots[`${owner}.${slot}`]?.base ?? themeSlots[slot]?.base;
  const page = design.page[slot]?.base;
  const type = design.types[owner]?.[slot]?.base;
  const block = blockId ? design.blocks[blockId]?.[slot]?.base : undefined;
  const mobileMap = blockId ? design.blocks[blockId]?.[slot]?.mobile : design.page[slot]?.mobile;
  return merge(merge(merge(merge(theme, page), type), block), mobile ? mobileMap : undefined);
}

export function renderCss(design: DesignDoc, themeSlots: Record<string, SlotStyles>, root = "[data-page-root]", themeId = design.themeId): string {
  const rules: string[] = [];
  const emit = (selector: string, styles: StyleMap, pseudo = "") => {
    const body = decl(styles);
    if (body) rules.push(`${selector}${pseudo}{${body}}`);
  };

  for (const [slot, styles] of Object.entries({ ...themeSlotsAsPage(themeSlots), ...design.page })) {
    if (!safeCssToken(slot)) continue;
    const resolved = resolveSlot(design, themeSlots, "page", slot);
    emit(`${root} [data-page-slot="${slot}"]`, resolved);
    if (styles.hover) emit(`${root} [data-page-slot="${slot}"]`, merge(resolved, styles.hover), ":hover");
    if (styles.mobile) {
      rules.push(`@container (max-width: 480px){${root} [data-page-slot="${slot}"]{${decl(merge(resolved, styles.mobile))}}}`);
    }
  }

  const typeSlots: Record<string, Record<string, SlotStyles>> = {};
  for (const [key, styles] of Object.entries(themeSlots)) {
    const [owner, slot] = key.split(".");
    if (!owner || !slot || owner === "page") continue;
    typeSlots[owner] = typeSlots[owner] ?? {};
    typeSlots[owner]![slot] = styles;
  }
  for (const [type, slots] of Object.entries(design.types)) {
    typeSlots[type] = { ...(typeSlots[type] ?? {}), ...slots };
  }
  for (const [type, slots] of Object.entries(typeSlots)) {
    if (!safeCssToken(type)) continue;
    for (const [slot, styles] of Object.entries(slots)) {
      if (!safeCssToken(slot)) continue;
      const resolved = resolveSlot(design, themeSlots, type, slot);
      const self = `${root} [data-block-type="${type}"][data-slot="${slot}"]`;
      const child = `${root} [data-block-type="${type}"] [data-slot="${slot}"]`;
      emit(self, resolved);
      emit(child, resolved);
      if (styles.hover) {
        emit(self, merge(resolved, styles.hover), ":hover");
        emit(child, merge(resolved, styles.hover), ":hover");
      }
      if (styles.focus) {
        emit(self, merge(resolved, styles.focus), ":focus");
        emit(child, merge(resolved, styles.focus), ":focus");
      }
      if (styles.pressed) {
        emit(self, merge(resolved, styles.pressed), ":active");
        emit(child, merge(resolved, styles.pressed), ":active");
      }
    }
  }

  for (const [blockId, slots] of Object.entries(design.blocks)) {
    if (!safeCssToken(blockId)) continue;
    for (const [slot, styles] of Object.entries(slots)) {
      if (!safeCssToken(slot)) continue;
      const typeGuess = "item";
      const resolved = resolveSlot(design, themeSlots, typeGuess, slot, blockId);
      const self = `${root} [data-block-id="${blockId}"][data-slot="${slot}"]`;
      const child = `${root} [data-block-id="${blockId}"] [data-slot="${slot}"]`;
      emit(self, merge(resolved, styles.base));
      emit(child, merge(resolved, styles.base));
      if (styles.hover) {
        emit(self, merge(resolved, styles.hover), ":hover");
        emit(child, merge(resolved, styles.hover), ":hover");
      }
      if (styles.mobile) {
        const mobile = decl(merge(resolved, styles.mobile));
        rules.push(`@container (max-width: 480px){${self}{${mobile}}${child}{${mobile}}}`);
      }
    }
  }

  rules.push(layoutCss(design.layout, root));
  rules.push(themeLookCss(themeId, root));
  rules.push(`@container (max-width:700px){${root} [data-page-slot="name"]{font-size:clamp(28px,8vw,42px);letter-spacing:-0.04em;overflow-wrap:anywhere}${root} [data-page-slot="container"]{padding-left:16px;padding-right:16px}}`);
  return rules.join("\n");
}

function themeLookCss(themeId: string, root: string): string {
  const header = `${root} [data-page-slot="header"]`;
  const name = `${root} [data-page-slot="name"]`;
  const feed = `${root} [data-layout-feed]`;
  const card = `${feed} > article`;
  switch (themeId) {
    case "swiss":
      return `${header}{border-top:8px solid #d7261e;border-bottom:1px solid #111;padding:18px 0 22px;margin-bottom:18px}${name}{letter-spacing:-0.07em}${card}{border-radius:0}${root} [data-slot="button"]{text-transform:uppercase;letter-spacing:0.08em;font-size:12px}`;
    case "brutalist":
      return `${header}{border:4px solid #000;padding:16px;margin-bottom:18px;background:#fff;box-shadow:8px 8px 0 #000}${name}{line-height:0.9}${card}{border-radius:0}${card}:hover{transform:translate(-2px,-2px)}${root} [data-page-slot="bio"]{font-family:"IBM Plex Mono",monospace}`;
    case "pastel":
      return `${header}{text-align:center;padding:12px 0 8px}${root} [data-page-slot="avatar"]{margin:0 auto 12px}${name}{font-weight:600}${card}{border-radius:28px}${feed} > :nth-child(3n) img{aspect-ratio:3/4}${feed} > :nth-child(3n+1) img{aspect-ratio:4/5}`;
    case "terminal":
      return `${header}{border-bottom:1px dashed #1f5a33;padding-bottom:16px;margin-bottom:16px}${name}::after{content:"_";animation:dxica-blink 1s steps(1) infinite}${card}{display:grid;grid-template-columns:120px minmax(0,1fr);column-gap:12px;align-items:start;overflow:visible}${card} img{grid-row:1 / span 4;width:100%;height:auto;min-height:120px;aspect-ratio:1/1;object-fit:cover}${card} h2,${card} p,${card} .dxica-card-foot{padding-left:0;padding-right:10px;min-width:0;overflow-wrap:anywhere}${root} [data-block-type="item"] [data-slot="text"]{display:block;-webkit-line-clamp:unset;overflow:visible}${card} .dxica-card-foot{grid-column:2;padding-bottom:10px}@keyframes dxica-blink{50%{opacity:0}}@media (max-width:700px){${card}{grid-template-columns:84px minmax(0,1fr)}${card} img{min-height:84px}}`;
    case "zine":
      return `${header}{transform:rotate(-1.5deg);margin-bottom:22px}${name}{text-transform:uppercase}${card}:nth-child(odd){transform:rotate(-1.4deg)}${card}:nth-child(even){transform:rotate(1.3deg)}${card}:nth-child(3n){transform:rotate(-0.4deg) translateY(8px)}${root} [data-slot="meta"]{font-family:"Courier New",monospace}`;
    case "luxury":
      return `${header}{text-align:center;padding:28px 0 32px;border-bottom:1px solid #c6a36a55;margin-bottom:28px}${root} [data-page-slot="avatar"]{margin:0 auto 16px}${name}{font-weight:500}${root} [data-page-slot="bio"]{letter-spacing:0.08em}${card}{border-radius:2px}${card} img{aspect-ratio:16/10}${root} [data-slot="button"]{letter-spacing:0.12em;text-transform:uppercase;font-size:11px;text-decoration:none;border-bottom:1px solid #c6a36a}`;
    case "y2k":
      return `${root} [data-page-slot="background"]{background-color:#c9d4f2;background-image:linear-gradient(125deg,#ffffff 0%,#8ea4d4 26%,#f3e9ff 50%,#b7c8ee 74%,#ffffff 100%)} ${header}{padding:8px 0 4px}${card}{position:relative;border-radius:32px;border:3px solid #f7fbff;background-image:linear-gradient(180deg,#ffffff 0%,#cfd9f6 46%,#f7f9ff 100%);box-shadow:inset 0 2px 0 #fff,inset 0 -12px 20px rgba(80,100,180,.22),0 18px 34px rgba(40,50,90,.3)}${card}::before{content:"";display:block;height:10px;background:linear-gradient(90deg,#ffffff,#9eb0e0 35%,#ffffff 55%,#c5b6f0 80%,#ffffff)}${card} img{aspect-ratio:16/10}${root} [data-block-type="item"] [data-slot="button"]{text-decoration:none;border-radius:999px;padding:6px 12px;background:linear-gradient(180deg,#fff,#c9d3f5);box-shadow:inset 0 1px 0 #fff}`;
    case "gallery":
      return `${feed}{gap:28px}${header}{padding:8px 0 28px}${name}{font-size:28px;font-weight:500;letter-spacing:0.16em;text-transform:uppercase}${card}{background:transparent}${card} img{aspect-ratio:3/4}${card}:hover img{transform:scale(1.03)}${card} img{transition:transform 240ms ease}${root} .dxica-card-foot{padding:8px 0 4px}`;
    case "newspaper":
      return `${header}{text-align:center;border-top:3px solid #1b1a17;border-bottom:1px solid #1b1a17;padding:14px 0 16px;margin-bottom:18px}${root} [data-page-slot="avatar"]{display:none}${name}{font-weight:700}${feed}{column-rule:1px solid #1b1a1733}${card}{border-bottom:1px solid #1b1a17;padding-bottom:8px;background:transparent}${card} img{aspect-ratio:3/2;filter:grayscale(0.35)}${root} [data-block-type="item"] h2{font-family:Newsreader,serif}`;
    case "neon":
      return `${header}{padding-bottom:12px}${name}{letter-spacing:0.02em}${card}{border:1px solid #ff2bd655}${card}:hover{box-shadow:0 0 36px #2bfff2}${root} [data-slot="button"]{color:#2bfff2}@keyframes dxica-glow{50%{filter:drop-shadow(0 0 10px #ff2bd6)}}${name}{animation:dxica-glow 3.2s ease-in-out infinite}`;
    case "organic":
      return `${header}{padding:8px 4px 18px}${root} [data-page-slot="avatar"]{border-radius:40% 60% 55% 45%}${card}{display:grid;grid-template-columns:minmax(0,220px) minmax(0,1fr);border-radius:22px 8px 26px 12px}${feed} > :nth-child(odd){border-radius:8px 24px 10px 22px}${card} img{grid-row:1 / span 4;height:100%;aspect-ratio:4/5;object-fit:cover}${card} h2,${card} p,${card} .dxica-card-foot{grid-column:2}${root} [data-page-slot="bio"]{font-style:italic}@media (max-width:700px){${card}{grid-template-columns:1fr}${card} img{grid-row:auto;height:auto}${card} h2,${card} p,${card} .dxica-card-foot{grid-column:1}}`;
    case "sport":
      return `${header}{border-bottom:6px solid #ffcc00;padding-bottom:12px;margin-bottom:16px}${name}{text-transform:uppercase;line-height:0.85}${card}{border-top:4px solid #ffcc00}${card} img{aspect-ratio:16/9}${root} [data-block-type="item"] h2{text-transform:uppercase}${root} [data-slot="button"]{color:#ffcc00;text-decoration:none;font-family:"Bebas Neue",sans-serif;letter-spacing:0.08em;font-size:18px}`;
    default:
      return "";
  }
}

function themeSlotsAsPage(themeSlots: Record<string, SlotStyles>): Record<string, SlotStyles> {
  const page: Record<string, SlotStyles> = {};
  for (const [key, value] of Object.entries(themeSlots)) {
    if (key.startsWith("page.")) page[key.slice(5)] = value;
  }
  return page;
}

export function layoutCss(layout: string, root: string): string {
  const feed = `${root} [data-layout-feed]`;
  switch (layout) {
    case "masonry":
      return `${feed}{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}${feed} > *{break-inside:avoid;min-width:0}@container (max-width:700px){${feed}{grid-template-columns:1fr}}@media (max-width:700px){${feed}{grid-template-columns:1fr}}`;
    case "bento":
      return `${feed}{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}${feed} > :nth-child(3n){grid-column:span 2}${feed} > :nth-child(5n){grid-row:span 2}@container (max-width:700px){${feed}{grid-template-columns:1fr 1fr}${feed} > :nth-child(n){grid-column:auto;grid-row:auto}}@media (max-width:700px){${feed}{grid-template-columns:minmax(0,1fr)}${feed} > :nth-child(n){grid-column:auto;grid-row:auto;min-width:0}}`;
    case "coverflow":
      return `${feed}{display:flex;gap:18px;overflow-x:auto;scroll-snap-type:x mandatory;padding:8px 2px 24px}${feed} > *{flex:0 0 min(920px,82%);scroll-snap-align:center}@media (max-width:700px){${feed} > *{flex-basis:88%}}`;
    case "list":
      return `${feed}{display:flex;flex-direction:column;gap:12px}`;
    case "timeline":
      return `${feed}{display:flex;flex-direction:column;gap:0;border-left:1px solid currentColor;padding-left:16px}${feed} > *{margin:0 0 20px}`;
    case "magazine":
      return `${feed}{display:grid;grid-template-columns:1.4fr 1fr;gap:18px}${feed} > :first-child{grid-row:span 2}@container (max-width:700px){${feed}{grid-template-columns:1fr}}@media (max-width:700px){${feed}{grid-template-columns:1fr}}`;
    case "marquee":
      return `${feed}{display:flex;gap:16px;overflow:hidden}${feed} > *{flex:0 0 240px;animation:dxica-marquee 24s linear infinite}@keyframes dxica-marquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}@media (prefers-reduced-motion:reduce){${feed} > *{animation:none}}`;
    case "canvas":
      return `${feed}{position:relative;min-height:70vh}${feed} > *{position:absolute}${feed} > :nth-child(1){left:4%;top:4%;width:44%}${feed} > :nth-child(2){left:52%;top:8%;width:40%}${feed} > :nth-child(3){left:8%;top:42%;width:36%}${feed} > :nth-child(4){left:48%;top:46%;width:44%}@container (max-width:700px){${feed}{position:static;display:flex;flex-direction:column;gap:12px}${feed} > *{position:static;width:auto}}`;
    default:
      return `${feed}{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}@container (max-width:700px){${feed}{grid-template-columns:1fr}}@media (max-width:700px){${feed}{grid-template-columns:1fr}}`;
  }
}

export function contrastRatio(fg: string, bg: string): number {
  const a = luminance(fg);
  const b = luminance(bg);
  const light = Math.max(a, b);
  const dark = Math.min(a, b);
  return (light + 0.05) / (dark + 0.05);
}

function luminance(color: string): number {
  const hex = color.replace("#", "");
  if (hex.length < 6) return 0;
  const rgb = [0, 2, 4].map((index) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!;
}
