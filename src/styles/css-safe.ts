const BLOCKED = /[<>{}]|<\/style|expression\s*\(|javascript:|@import|behavior\s*:/i;

export function safeCssToken(value: string): string | null {
  return /^[A-Za-z0-9_-]+$/.test(value) ? value : null;
}

function cssUrls(value: string): string[] {
  const urls: string[] = [];
  const lower = value.toLowerCase();
  let index = 0;
  while (index < value.length) {
    const start = lower.indexOf("url(", index);
    if (start < 0) break;
    let cursor = start + 4;
    while (value[cursor] === " ") cursor += 1;
    const quote = value[cursor] === '"' || value[cursor] === "'" ? value[cursor] : "";
    if (quote) cursor += 1;
    let target = "";
    if (quote) {
      while (cursor < value.length && value[cursor] !== quote) {
        target += value[cursor];
        cursor += 1;
      }
      if (value[cursor] === quote) cursor += 1;
    } else {
      while (cursor < value.length && value[cursor] !== ")") {
        target += value[cursor];
        cursor += 1;
      }
    }
    while (value[cursor] === " ") cursor += 1;
    if (value[cursor] === ")") cursor += 1;
    urls.push(target.trim());
    index = cursor;
  }
  return urls;
}

export function safeCssValue(value: string | number | boolean): string | null {
  const text = String(value).trim();
  if (!text || BLOCKED.test(text)) return null;
  if (/url\s*\(/i.test(text)) {
    const urls = cssUrls(text);
    if (!urls.length) return null;
    for (const target of urls) {
      const local = target.startsWith("/") && !target.startsWith("//");
      const image = /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml)[;,]/i.test(target);
      if (!local && !image) return null;
    }
  }
  return text;
}

export function sanitizeDesign(input: Record<string, unknown>): Record<string, unknown> {
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(walk);
    if (typeof value === "number" || typeof value === "boolean") {
      return safeCssValue(value) === null ? "" : value;
    }
    if (typeof value === "string") return safeCssValue(value) ?? "";
    if (!value || typeof value !== "object") return value;
    const next: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (!safeCssToken(key) && key !== "themeId" && key !== "layout" && key !== "locks") continue;
      next[key] = walk(entry);
    }
    return next;
  };
  return walk(input) as Record<string, unknown>;
}
