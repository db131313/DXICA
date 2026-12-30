export const PROPERTY_GROUPS = [
  "type",
  "color",
  "background",
  "border",
  "effects",
  "space",
  "motion",
  "states",
] as const;

export type PropertyGroup = (typeof PROPERTY_GROUPS)[number];

export const BLOCK_TYPES = [
  "header",
  "feed",
  "item",
  "gallery",
  "video",
  "text",
  "link",
  "social",
  "embed",
  "quote",
  "stats",
  "divider",
  "spacer",
] as const;

export type BlockType = (typeof BLOCK_TYPES)[number];

export const PAGE_SLOTS = [
  "background",
  "container",
  "header",
  "avatar",
  "name",
  "bio",
  "socialLinks",
  "footer",
] as const;

export const CARD_SLOTS = ["frame", "media", "title", "text", "meta", "sourceIcon", "button"] as const;

const ALL: PropertyGroup[] = [...PROPERTY_GROUPS];
const TEXT: PropertyGroup[] = ["type", "color", "effects", "space", "motion", "states"];
const BOX: PropertyGroup[] = ["color", "background", "border", "effects", "space", "motion"];

export type SlotDef = { id: string; groups: PropertyGroup[]; useful: string[] };

export type BlockDef = { type: BlockType; slots: SlotDef[] };

function slot(id: string, groups: PropertyGroup[], useful: string[]): SlotDef {
  return { id, groups, useful };
}

export const pageRegistry: SlotDef[] = [
  slot("background", ["color", "background", "effects"], ["background", "color"]),
  slot("container", BOX, ["padding", "width", "gap"]),
  slot("header", [...BOX, "type"], ["padding", "background"]),
  slot("avatar", BOX, ["radius", "width", "shape"]),
  slot("name", TEXT, ["fontFamily", "fontSize", "color"]),
  slot("bio", TEXT, ["fontFamily", "fontSize", "color"]),
  slot("socialLinks", [...BOX, "states"], ["gap", "color"]),
  slot("footer", TEXT, ["fontSize", "color"]),
];

export const blockRegistry: Record<BlockType, BlockDef> = {
  header: { type: "header", slots: [slot("frame", ALL, ["padding", "background"]), slot("title", TEXT, ["fontSize", "fontFamily"]), slot("text", TEXT, ["fontSize", "color"])] },
  feed: { type: "feed", slots: [slot("frame", BOX, ["gap", "padding"]), slot("media", BOX, ["aspectRatio", "radius"]), slot("title", TEXT, ["fontSize", "fontFamily"]), slot("text", TEXT, ["fontSize", "lineClamp"]), slot("meta", TEXT, ["fontSize", "color"]), slot("sourceIcon", BOX, ["width", "color"]), slot("button", [...BOX, "states"], ["background", "radius"])] },
  item: { type: "item", slots: [slot("frame", ALL, ["padding", "background", "radius"]), slot("media", BOX, ["aspectRatio", "objectFit"]), slot("title", TEXT, ["fontSize", "fontFamily", "color"]), slot("text", TEXT, ["fontSize", "lineClamp"]), slot("meta", TEXT, ["fontSize", "color"]), slot("sourceIcon", BOX, ["width"]), slot("button", [...BOX, "states"], ["background", "color"])] },
  gallery: { type: "gallery", slots: [slot("frame", BOX, ["gap"]), slot("media", BOX, ["aspectRatio", "radius"])] },
  video: { type: "video", slots: [slot("frame", BOX, ["radius", "padding"]), slot("media", BOX, ["aspectRatio"]), slot("title", TEXT, ["fontSize"])] },
  text: { type: "text", slots: [slot("frame", BOX, ["padding"]), slot("text", TEXT, ["fontSize", "fontFamily", "color"])] },
  link: { type: "link", slots: [slot("frame", BOX, ["padding"]), slot("button", [...BOX, "states", "type"], ["background", "color", "radius"])] },
  social: { type: "social", slots: [slot("frame", BOX, ["gap"]), slot("button", [...BOX, "states"], ["background", "radius"])] },
  embed: { type: "embed", slots: [slot("frame", BOX, ["radius", "padding"]), slot("button", [...BOX, "states"], ["background"])] },
  quote: { type: "quote", slots: [slot("frame", BOX, ["padding", "background"]), slot("text", TEXT, ["fontSize", "fontFamily"]), slot("meta", TEXT, ["fontSize", "color"])] },
  stats: { type: "stats", slots: [slot("frame", BOX, ["gap", "padding"]), slot("title", TEXT, ["fontSize"]), slot("text", TEXT, ["fontSize", "color"])] },
  divider: { type: "divider", slots: [slot("frame", ["border", "space", "color"], ["color", "margin"])] },
  spacer: { type: "spacer", slots: [slot("frame", ["space"], ["height"])] },
};

export function allSelectableSlots(): { owner: string; slot: string }[] {
  const rows = pageRegistry.map((entry) => ({ owner: "page", slot: entry.id }));
  for (const block of Object.values(blockRegistry)) {
    for (const entry of block.slots) rows.push({ owner: block.type, slot: entry.id });
  }
  return rows;
}
