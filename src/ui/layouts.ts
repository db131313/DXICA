import type { LayoutId } from "@/styles/registry";
import { MORE_ICONS, MORE_IDS, MORE_NAMES, layoutMore } from "./layouts-more";

export type TileInput = { ar: number; img?: string; tiny?: boolean };
export type Place = { x: number; y: number; w: number; h: number; z: number; rx: number; ry: number; rz?: number; o: number; push?: number; jump?: number; helix?: number; two?: number };
export type LayoutResult = Place[] & { height?: number };

export const D3 = new Set<LayoutId>(["orbit", "drum", "helix", "swell", "tunnel", "deck", ...MORE_IDS]);
export const LIVE = new Set<LayoutId>(["swell", "tunnel", "deck", ...MORE_IDS.filter((id) => id !== "dome")]);
export const NAMES: Record<LayoutId, string> = {
  rows: "Rows", grid: "Grid", columns: "Columns", bento: "Bento", orbit: "Orbit", drum: "Drum", helix: "Helix", swell: "Swell", tunnel: "Tunnel", deck: "Deck", ...MORE_NAMES,
};

const put = (x: number, y: number, w: number, h: number, e: Partial<Place> = {}): Place => ({ x, y, w, h, z: 0, rx: 0, ry: 0, o: 1, ...e });
const fit = (ar: number, area: number) => {
  const h = Math.sqrt(area / ar);
  return [h * ar, h] as const;
};
const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function layoutPlaces(
  layout: LayoutId,
  tiles: TileInput[],
  opts: { W: number; H: number; size: number; gap: number; t: number; pos: number; yaw?: number; pitch?: number; mx?: number; my?: number },
): LayoutResult {
  const more = layoutMore(layout, tiles, { yaw: 0, pitch: 0, mx: 0, my: 0, ...opts });
  if (more) return more;
  const { W, H, size, gap } = opts;
  const inner = Math.min(W - (W < 700 ? 16 : 48), 2000);
  const pad = W < 700 ? 104 : 80;
  if (layout === "rows") {
    const out: LayoutResult = [];
    let y = pad;
    let row: number[] = [];
    let sum = 0;
    const flush = (last: boolean) => {
      let h = (inner - gap * (row.length - 1)) / sum;
      if (last) h = Math.min(h, size * 1.2);
      let x = -inner / 2;
      for (const ar of row) {
        out.push(put(x + (ar * h) / 2, y + h / 2, ar * h, h));
        x += ar * h + gap;
      }
      y += h + gap;
      row = [];
      sum = 0;
    };
    for (const tile of tiles) {
      row.push(tile.ar);
      sum += tile.ar;
      if (sum * size * (W < 700 ? 0.7 : 1) + gap * (row.length - 1) >= inner) flush(false);
    }
    if (row.length) flush(true);
    out.height = y;
    return out;
  }
  if (layout === "grid") {
    const c = Math.max(2, Math.round(inner / (size * (W < 700 ? 0.75 : 1))));
    const s = (inner - gap * (c - 1)) / c;
    const out: LayoutResult = tiles.map((_, i) => put(-inner / 2 + (i % c) * (s + gap) + s / 2, pad + Math.floor(i / c) * (s + gap) + s / 2, s, s));
    out.height = pad + Math.ceil(tiles.length / c) * (s + gap);
    return out;
  }
  if (layout === "columns") {
    const c = Math.max(2, Math.round(inner / (size * 1.15 * (W < 700 ? 0.75 : 1))));
    const s = (inner - gap * (c - 1)) / c;
    const ys = Array(c).fill(pad);
    const out: LayoutResult = tiles.map((tile) => {
      const k = ys.indexOf(Math.min(...ys));
      const h = s / tile.ar;
      const y = ys[k]!;
      ys[k] = y + h + gap;
      return put(-inner / 2 + k * (s + gap) + s / 2, y + h / 2, s, h);
    });
    out.height = Math.max(...ys, pad);
    return out;
  }
  if (layout === "bento") {
    const c = W < 700 ? 2 : Math.max(4, Math.round(inner / size));
    const s = (inner - gap * (c - 1)) / c;
    const occ: number[] = [];
    const free = (x: number, y: number, cw: number, ch: number) => {
      for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) if (x + i >= c || occ[(y + j) * c + x + i]) return false;
      return true;
    };
    let bottom = 0;
    const out: LayoutResult = tiles.map((tile, i) => {
      let cw = 1;
      let ch = 1;
      if (i % 9 === 0 && tile.img && !tile.tiny) cw = ch = 2;
      else if (!tile.tiny && tile.ar > 1.45 && i % 3 === 1) cw = 2;
      else if (!tile.tiny && tile.ar < 0.8 && i % 3 === 2) ch = 2;
      for (let k = 0; ; k++) {
        const x = k % c;
        const y = Math.floor(k / c);
        if (!free(x, y, cw, ch)) {
          if (!occ[k] && free(x, y, 1, 1)) {
            cw = 1;
            ch = 1;
          } else continue;
        }
        for (let j = 0; j < ch; j++) for (let q = 0; q < cw; q++) occ[(y + j) * c + x + q] = 1;
        bottom = Math.max(bottom, y + ch);
        const tw = cw * s + (cw - 1) * gap;
        const th = ch * s + (ch - 1) * gap;
        return put(-inner / 2 + x * (s + gap) + tw / 2, pad + y * (s + gap) + th / 2, tw, th);
      }
    });
    out.height = pad + bottom * (s + gap);
    return out;
  }
  if (layout === "orbit") {
    const n = Math.max(tiles.length, 1);
    const R = Math.min(W * 0.44, H * 0.42, 480);
    const A = ((12.57 * R * R) / n) * 0.62;
    return tiles.map((tile, i) => {
      const p = Math.asin(1 - (2 * (i + 0.5)) / n);
      const th = i * 2.39996;
      const [w, h] = fit(cl(tile.ar, 0.7, 1.5), A);
      return put(R * Math.cos(p) * Math.sin(th), -R * Math.sin(p), w, h, { z: R * Math.cos(p) * Math.cos(th), ry: th * 57.2958, rx: p * 57.2958 });
    });
  }
  if (layout === "drum") {
    const rows = W < 700 ? 4 : 3;
    const c = Math.max(1, Math.ceil(tiles.length / rows));
    const h = Math.min(H * 0.2, size) * (W < 700 ? 0.6 : 1);
    const w = h * 1.15;
    const R = Math.max((c * (w + gap + 6)) / 6.2832, 260);
    return tiles.map((_, i) => {
      const k = i % c;
      const r = Math.floor(i / c);
      const th = ((k + (r % 2) / 2) / c) * 6.2832;
      return put(R * Math.sin(th), (r - (rows - 1) / 2) * (h + gap + 6), w, h, { z: R * Math.cos(th), ry: th * 57.2958, push: W < 700 ? R * 1.1 : R * 0.55 });
    });
  }
  if (layout === "helix") {
    const R = Math.min(W * 0.4, 430);
    const h = Math.min(size * 0.75, H * 0.19) * (W < 700 ? 0.62 : 1);
    const n = tiles.length;
    const st = Math.min((h * 1.45) / R, 0.8);
    return tiles.map((tile, i) => {
      const th = i * st;
      const w = h * cl(tile.ar, 0.7, 1.5);
      return put(R * Math.sin(th), (i - n / 2) * h * 1.12 * st / 6.2832, w, h, { z: R * Math.cos(th), ry: th * 57.2958, helix: 1 });
    });
  }
  if (layout === "swell") {
    const c = Math.ceil(Math.sqrt(tiles.length * 1.7) || 1);
    const s = Math.max((W * 1.25) / c, W < 700 ? 84 : 96);
    const r = Math.ceil(tiles.length / c);
    return tiles.map((_, i) => {
      const x = (i % c - (c - 1) / 2) * s;
      const y = (Math.floor(i / c) - (r - 1) / 2) * s;
      const q = opts.t * 1.1 + x * 0.0052 + y * 0.0066;
      return put(x, y, s - gap - 4, s - gap - 4, { z: Math.sin(q) * 110, ry: -Math.cos(q) * 17, rx: Math.cos(q) * 17 });
    });
  }
  if (layout === "tunnel") {
    const per = W < 700 ? 6 : 8;
    const R = Math.min(Math.max(W, H) * 0.42, 560);
    const ringGap = 300;
    const D = Math.max(1, Math.ceil(tiles.length / per)) * ringGap;
    return tiles.map((_, i) => {
      const k = i % per;
      const ring = Math.floor(i / per);
      const th = ((k + (ring % 2) / 2) / per) * 6.2832;
      const z = ((((ring * ringGap + opts.t * 130 + opts.pos * 160) % D) + D) % D) - D + 500;
      const s = R * 0.62;
      return put(Math.sin(th) * R, -Math.cos(th) * R * 0.8, s, s * 0.75, {
        z,
        rx: -Math.cos(th) * -62,
        ry: -Math.sin(th) * 62,
        o: cl((z + D - 500) / 500, 0, 1) * cl((820 - z) / 300, 0, 1),
        jump: 1,
      });
    });
  }
  const n = Math.max(tiles.length, 1);
  const h = Math.min(H * 0.5, 430);
  const order = tiles.map((_, i) => i);
  const front = ((Math.round(opts.pos) % n) + n) % n;
  if (tiles[front]?.tiny) {
    const swap = order.find((i) => i !== front && !tiles[i]?.tiny);
    if (swap !== undefined) {
      order[front] = swap;
      order[swap] = front;
    }
  }
  const placed: LayoutResult = [];
  order.forEach((tileIndex, slot) => {
    const tile = tiles[tileIndex]!;
    const d = ((((slot - opts.pos) % n) + n * 1.5) % n) - n / 2;
    const s = Math.sign(d);
    const m = Math.min(Math.abs(d), 1);
    const w = Math.min(h * cl(tile.ar, 0.7, 1.3), W * 0.72);
    placed[tileIndex] = put(s * (m * h * 0.62 + Math.max(Math.abs(d) - 1, 0) * h * 0.2), 0, w, h, {
      z: -m * 190 - Math.abs(d) * 22,
      ry: -s * m * 58,
      o: cl(9 - Math.abs(d), 0, 1),
      jump: Math.abs(d) > n / 2 - 1 ? 1 : 0,
    });
  });
  return placed;
}

function shrinkTinyGrid(layout: LayoutId, tiles: TileInput[], places: LayoutResult): LayoutResult {
  tiles.forEach((tile, i) => {
    const place = places[i];
    if (!tile.tiny || !place) return;
    place.w *= 0.52;
    place.h *= 0.52;
  });
  void layout;
  return places;
}

/** Shrink a card so its on-screen box stays within the bitmap at this pixel density. */
export function fitPlaceToPixels(
  place: { w: number; h: number },
  width: number | undefined,
  height: number | undefined,
  perspScale: number,
  dpr: number,
): { w: number; h: number } {
  if (!width || !height || !place.w || !place.h) return { w: place.w, h: place.h };
  const density = Math.max(dpr, 1);
  const scale = Math.max(perspScale, 1);
  const fit = Math.min(1, width / density / (place.w * scale), height / density / (place.h * scale));
  if (fit >= 0.999) return { w: place.w, h: place.h };
  return { w: place.w * fit, h: place.h * fit };
}

export function layoutCards(
  layout: LayoutId,
  tiles: TileInput[],
  opts: { W: number; H: number; size: number; gap: number; t: number; pos: number; yaw?: number; pitch?: number; mx?: number; my?: number },
): LayoutResult {
  return shrinkTinyGrid(layout, tiles, layoutPlaces(layout, tiles, opts));
}

export const LOOKS: [LayoutId, { gap: number; r: number; tone: PageTone; shadow: number; bg: number; bw: number; size: number }][] = [
  ["rows", { gap: 4, r: 0, tone: "None", shadow: 0, bg: 1, bw: 0, size: 220 }],
  ["columns", { gap: 22, r: 4, tone: "None", shadow: 0, bg: 2, bw: 0, size: 270 }],
  ["grid", { gap: 0, r: 0, tone: "Mono", shadow: 0, bg: 4, bw: 0, size: 240 }],
  ["bento", { gap: 12, r: 24, tone: "Vivid", shadow: 0, bg: 3, bw: 0, size: 240 }],
  ["orbit", { gap: 8, r: 6, tone: "None", shadow: 0, bg: 7, bw: 0, size: 220 }],
  ["drum", { gap: 8, r: 0, tone: "Mono", shadow: 0, bg: 5, bw: 0, size: 200 }],
  ["helix", { gap: 8, r: 14, tone: "Vivid", shadow: 0, bg: 8, bw: 0, size: 220 }],
  ["swell", { gap: 2, r: 0, tone: "None", shadow: 0, bg: 6, bw: 0, size: 220 }],
  ["tunnel", { gap: 8, r: 4, tone: "None", shadow: 0, bg: 6, bw: 0, size: 220 }],
  ["deck", { gap: 8, r: 8, tone: "None", shadow: 40, bg: 2, bw: 0, size: 220 }],
  ["grid", { gap: 20, r: 100, tone: "None", shadow: 0, bg: 8, bw: 0, size: 230 }],
];

type PageTone = "None" | "Mono" | "Warm" | "Cold" | "Vivid" | "Faded";

export const ICONS: Record<LayoutId, string> = {
  rows: "M2 3h9v8H2zM12 3h10v8H12zM2 12h6v8H2zM9 12h13v8H9z",
  grid: "M2 2h6v6H2zM9 2h6v6H9zM16 2h6v6h-6zM2 9h6v6H2zM9 9h6v6H9zM16 9h6v6h-6zM2 16h6v6H2zM9 16h6v6H9zM16 16h6v6h-6z",
  columns: "M2 2h6v11H2zM2 14h6v8H2zM9 2h6v6H9zM9 9h6v13H9zM16 2h6v9h-6zM16 12h6v10h-6z",
  bento: "M2 2h13v13H2zM16 2h6v6h-6zM16 9h6v13h-6zM2 16h6v6H2zM9 16h6v6H9z",
  orbit: "M9 1h6v4H9zM3 6h5v5H3zM9 7h6v6H9zM16 6h5v5h-5zM4 13h4v5H4zM9 15h6v4H9zM16 13h4v5h-4zM10 20h4v3h-4z",
  drum: "M1 7l3-1v12l-3-1zM5 6l4-1v14l-4-1zM10 5h4v14h-4zM15 5l4 1v12l-4 1zM20 6l3 1v10l-3 1z",
  helix: "M3 2h6v4H3zM10 5h6v4h-6zM16 9h5v4h-5zM9 12h6v4H9zM3 15h5v4H3zM9 19h6v4H9z",
  swell: "M1 9l5-3v5l-5 3zM7 6l5 2v5l-5-2zM13 8l5-3v5l-5 3zM19 5l4 1v5l-4-1zM1 16l5-3v5l-5 3zM7 13l5 2v5l-5-2zM13 15l5-3v5l-5 3zM19 12l4 1v5l-4-1z",
  tunnel: "M1 1h22l-5 5H6zM1 2l5 5v10l-5 5zM23 2v20l-5-5V7zM6 18h12l5 5H1zM9 9h6v6H9z",
  ...MORE_ICONS,
  deck: "M1 7l5 2v6l-5 2zM7 4h10v16H7zM23 7l-5 2v6l5 2z",
};
