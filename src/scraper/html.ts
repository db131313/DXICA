import { decodeEntities, toPlainText } from "./text";

export function extractLinks(html: string, base: string): { rel: string; href: string; type: string }[] {
  const links: { rel: string; href: string; type: string }[] = [];
  const re = /<link\b([^>]+)>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) {
    const attrs = match[1] ?? "";
    const rel = /rel=["']([^"']+)["']/i.exec(attrs)?.[1] ?? "";
    const href = /href=["']([^"']+)["']/i.exec(attrs)?.[1] ?? "";
    const type = /type=["']([^"']+)["']/i.exec(attrs)?.[1] ?? "";
    if (href) {
      try {
        links.push({ rel, href: new URL(href, base).toString(), type });
      } catch {
        // skip bad hrefs
      }
    }
  }
  return links;
}

export function extractMeta(html: string): Record<string, string> {
  const meta: Record<string, string> = {};
  const re = /<meta\b([^>]+)>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) {
    const attrs = match[1] ?? "";
    const key = (/property=["']([^"']+)["']/i.exec(attrs)?.[1] ?? /name=["']([^"']+)["']/i.exec(attrs)?.[1] ?? "").toLowerCase();
    const content = /content=["']([^"']*)["']/i.exec(attrs)?.[1] ?? "";
    if (key && content) meta[key] = decodeEntities(content);
  }
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  if (title) meta.title = toPlainText(title);
  return meta;
}

export function extractJsonLd(html: string): unknown[] {
  const blocks: unknown[] = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) {
    try {
      blocks.push(JSON.parse(match[1] ?? "null"));
    } catch {
      // ignore invalid JSON-LD
    }
  }
  return blocks;
}
