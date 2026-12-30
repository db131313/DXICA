import type { FetchResult, NormalizedItem, SourceType } from "./types";

function item(partial: Partial<NormalizedItem> & { externalId: string; sourceType: SourceType; title: string }): NormalizedItem {
  const url = partial.url ?? `https://example.com/${partial.sourceType}/${partial.externalId}`;
  return {
    kind: partial.kind ?? "article",
    url,
    canonicalUrl: url,
    text: partial.text ?? `${partial.title}. Sample data for local DXICA.`,
    author: partial.author ?? "Sample",
    publishedAt: partial.publishedAt ?? new Date(Date.now() - Number(partial.externalId.replace(/\D/g, "") || 1) * 36e5).toISOString(),
    media: partial.media ?? [{ type: "image", url: `/sample/${(Number(partial.externalId.replace(/\D/g, "") || 1) % 6) + 1}.webp`, width: 1200, height: 800, alt: partial.title }],
    raw: { sample: true },
    ...partial,
  };
}

export function keywordFixtures(query: string, refresh = false): FetchResult {
  const q = query.trim() || "DXICA";
  const kinds: NormalizedItem["kind"][] = ["video", "article", "post", "image", "mention", "article"];
  const items: NormalizedItem[] = [];
  for (let i = 1; i <= 28; i += 1) {
    const kind = kinds[i % kinds.length]!;
    items.push(
      item({
        externalId: `kw-${q}-${i}`,
        sourceType: "keyword",
        kind,
        title: `${q} ${kind} ${i}`,
        text: `${q} appears in this public ${kind}. Sample data.`,
        author: i % 5 === 0 ? "Other Person" : q,
        url: `https://example.com/${encodeURIComponent(q)}/${i}`,
        publishedAt: new Date(Date.now() - i * 18e5 * 8).toISOString(),
      }),
    );
  }
  if (refresh) {
    items.push(
      item({
        externalId: `kw-${q}-refresh`,
        sourceType: "keyword",
        kind: "article",
        title: `${q} new note`,
        text: `${q} published a new public note. Sample data.`,
        author: q,
      }),
    );
  }
  // Same-name stranger, used once a page becomes personal.
  items.push(
    item({
      externalId: `kw-${q}-stranger`,
      sourceType: "keyword",
      kind: "mention",
      title: `${q} wins a local gardening prize`,
      text: `A different person named ${q} was mentioned in a community newsletter.`,
      author: "Town Crier",
      url: `https://elsewhere.example/${encodeURIComponent(q)}-prize`,
    }),
  );
  return {
    profile: { name: q, bio: `Public results for ${q}.`, avatarUrl: "/sample/avatar.webp" },
    items,
  };
}

export function handleFixtures(sourceType: SourceType, handle: string): FetchResult {
  if (handle === "empty-source") return { items: [] };
  const items: NormalizedItem[] = [];
  for (let i = 1; i <= 8; i += 1) {
    items.push(
      item({
        externalId: `${sourceType}-${handle}-${i}`,
        sourceType,
        kind: sourceType === "github" ? "repo" : sourceType === "youtube" || sourceType === "tiktok" ? "video" : "post",
        title: `${handle} on ${sourceType} ${i}`,
        author: handle,
        url: `https://example.com/${sourceType}/${handle}/${i}`,
      }),
    );
  }
  return {
    profile: { name: handle, bio: `${handle} on ${sourceType}. Sample data.`, avatarUrl: "/sample/avatar.webp" },
    items,
  };
}

export function mentionsForOtherPerson(name: string): NormalizedItem[] {
  return [
    item({
      externalId: `mention-other-${name}`,
      sourceType: "keyword",
      kind: "mention",
      title: `${name} opens a bakery downtown`,
      text: `${name} is a pastry chef with no connection to the page owner.`,
      author: "City Desk",
      url: `https://news.example/${encodeURIComponent(name)}-bakery`,
    }),
  ];
}
