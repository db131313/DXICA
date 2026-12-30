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
      if (key === "lineClamp") {
        return `display:-webkit-box;-webkit-box-orient:vertical;overflow:hidden;-webkit-line-clamp:${value};`;
      }
      if (key === "gradientText") {
        return `background-image:${value};-webkit-background-clip:text;background-clip:text;color:transparent;`;
      }
      if (key === "shape" && value === "circle") return "border-radius:50%;";
      if (key === "shape" && value === "squircle") return "border-radius:28%;";
      if (key === "shape" && value === "arch") return "border-radius:50% 50% 8px 8px;";
      if (key === "shape" && value === "blob") return "border-radius:40% 60% 55% 45%;";
      if (key === "shape" && value === "ticket") return "clip-path:polygon(0 8%,8% 0,92% 0,100% 8%,100% 92%,92% 100%,8% 100%,0 92%);";
      const css = PROP[key] ?? key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      const unitless = typeof value === "number" && !["fontWeight", "opacity", "lineHeight", "zIndex"].includes(key);
      return `${css}:${unitless ? `${value}px` : String(value)};`;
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

export function renderCss(design: DesignDoc, themeSlots: Record<string, SlotStyles>, root = "[data-page-root]"): string {
  const rules: string[] = [];
  const emit = (selector: string, styles: StyleMap, pseudo = "") => {
    const body = decl(styles);
    if (body) rules.push(`${selector}${pseudo}{${body}}`);
  };

  for (const [slot, styles] of Object.entries({ ...themeSlotsAsPage(themeSlots), ...design.page })) {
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
    for (const [slot, styles] of Object.entries(slots)) {
      const resolved = resolveSlot(design, themeSlots, type, slot);
      emit(`${root} [data-block-type="${type}"] [data-slot="${slot}"]`, resolved);
      if (styles.hover) emit(`${root} [data-block-type="${type}"] [data-slot="${slot}"]`, merge(resolved, styles.hover), ":hover");
      if (styles.focus) emit(`${root} [data-block-type="${type}"] [data-slot="${slot}"]`, merge(resolved, styles.focus), ":focus");
      if (styles.pressed) emit(`${root} [data-block-type="${type}"] [data-slot="${slot}"]`, merge(resolved, styles.pressed), ":active");
    }
  }

  for (const [blockId, slots] of Object.entries(design.blocks)) {
    for (const [slot, styles] of Object.entries(slots)) {
      const typeGuess = "item";
      const resolved = resolveSlot(design, themeSlots, typeGuess, slot, blockId);
      emit(`${root} [data-block-id="${blockId}"] [data-slot="${slot}"]`, merge(resolved, styles.base));
      if (styles.hover) emit(`${root} [data-block-id="${blockId}"] [data-slot="${slot}"]`, merge(resolved, styles.hover), ":hover");
      if (styles.mobile) {
        rules.push(`@container (max-width: 480px){${root} [data-block-id="${blockId}"] [data-slot="${slot}"]{${decl(merge(resolved, styles.mobile))}}}`);
      }
    }
  }

  rules.push(layoutCss(design.layout, root));
  rules.push(`@container (max-width:700px){${root} [data-page-slot="name"]{font-size:clamp(28px,8vw,42px);letter-spacing:-0.04em;overflow-wrap:anywhere}${root} [data-page-slot="container"]{padding-left:16px;padding-right:16px}}`);
  return rules.join("\n");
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
      return `${feed}{columns:2;column-gap:16px}${feed} > *{break-inside:avoid;margin-bottom:16px}@container (max-width:700px){${feed}{columns:1}}@media (max-width:700px){${feed}{columns:1}}`;
    case "bento":
      return `${feed}{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}${feed} > :nth-child(3n){grid-column:span 2}${feed} > :nth-child(5n){grid-row:span 2}@container (max-width:700px){${feed}{grid-template-columns:1fr 1fr}}@media (max-width:700px){${feed}{grid-template-columns:1fr}}`;
    case "coverflow":
      return `${feed}{display:flex;gap:16px;overflow-x:auto;scroll-snap-type:x mandatory}${feed} > *{flex:0 0 min(420px,82%);scroll-snap-align:center}@media (max-width:700px){${feed} > *{flex-basis:86%}}`;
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
