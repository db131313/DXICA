"use client";

import { safeHref, safeImageSrc } from "@/lib/safe-url";
import { renderCss } from "@/styles/css";
import { googleFontsHref, GOOGLE_FONTS } from "@/styles/fonts";
import { shuffleTheme, themeById } from "@/styles/themes";
import type { DesignDoc, ResolvedItem } from "@/styles/types";

type Block = { id: string; type: string; content: unknown };

export function PageRenderer({
  design,
  profile,
  items,
  blocks,
  kind,
  plan,
  hideBadge,
  customCss,
  mode,
  selected,
  onSelect,
  onEditItem,
  onReorder,
  appHref = "/",
}: {
  design: DesignDoc;
  profile: { name?: string; bio?: string; avatarUrl?: string };
  items: ResolvedItem[];
  blocks: Block[];
  kind: string;
  plan: string;
  hideBadge: boolean;
  customCss?: string;
  mode: "editor" | "live";
  selected?: { owner: string; slot: string; blockId?: string } | null;
  onSelect?: (next: { owner: string; slot: string; blockId?: string }) => void;
  onEditItem?: (itemId: string, field: "title" | "text", value: string) => void;
  onReorder?: (fromId: string, toId: string) => void;
  appHref?: string;
}) {
  const theme = design.themeId.startsWith("shuffle-")
    ? shuffleTheme(Number(design.themeId.slice("shuffle-".length)) || 1, design.locks)
    : themeById(design.themeId);
  const fonts = [...theme.fonts, ...GOOGLE_FONTS.slice(0, 2)];
  const css = (renderCss(design, theme.slots, "[data-page-root]", theme.id) + (customCss ?? "")).replace(/</g, "\\3c ");
  const feed = blocks.find((block) => block.type === "feed") ?? { id: "feed", type: "feed", content: {} };

  return (
    <div data-page-root data-theme={theme.id} data-mode={mode} className="dxica-page" style={{ containerType: "inline-size", width: "100%", minHeight: "100vh", paddingTop: mode === "editor" ? 52 : 0, paddingBottom: mode === "editor" ? 180 : 0 }}>
      <link rel="stylesheet" href={googleFontsHref(fonts)} />
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <div data-page-slot="background" style={{ minHeight: "100vh", width: "100%" }}>
        <div data-page-slot="container">
          <header
            data-page-slot="header"
            data-block-id={blocks.find((block) => block.type === "header")?.id}
            data-block-type="header"
            data-slot="frame"
          >
            {safeImageSrc(profile.avatarUrl) ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                data-page-slot="avatar"
                src={safeImageSrc(profile.avatarUrl)}
                alt=""
                width={88}
                height={88}
                onClick={mode === "editor" ? () => onSelect?.({ owner: "page", slot: "avatar" }) : undefined}
              />
            ) : null}
            <h1
              data-slot="title"
              data-page-slot="name"
              data-selected={selected?.slot === "name" ? "true" : undefined}
              onClick={mode === "editor" ? () => onSelect?.({ owner: "page", slot: "name" }) : undefined}
            >
              {profile.name || "Untitled"}
            </h1>
            <p data-slot="text" data-page-slot="bio" onClick={mode === "editor" ? () => onSelect?.({ owner: "page", slot: "bio" }) : undefined}>
              {profile.bio}
            </p>
            <div data-page-slot="socialLinks" />
          </header>

          {blocks
            .filter((block) => block.type !== "header" && block.type !== "feed")
            .map((block) => (
              <ExtraBlock key={block.id} block={block} mode={mode} onSelect={onSelect} />
            ))}

          <div
            data-layout-feed
            data-block-id={feed.id}
            data-block-type="feed"
            data-slot="frame"
            onClick={mode === "editor" ? () => onSelect?.({ owner: "feed", slot: "frame", blockId: feed.id }) : undefined}
          >
            {items.map((item) => (
              <article
                key={item.id}
                data-block-id={item.id}
                data-block-type="item"
                data-item-id={item.id}
                data-slot="frame"
                draggable={mode === "editor"}
                onDragStart={(event) => event.dataTransfer.setData("text/plain", item.id)}
                onDragOver={(event) => {
                  if (mode === "editor") event.preventDefault();
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const from = event.dataTransfer.getData("text/plain");
                  if (from && from !== item.id) onReorder?.(from, item.id);
                }}
                onClick={
                  mode === "editor"
                    ? (event) => {
                        event.stopPropagation();
                        onSelect?.({ owner: "item", slot: "frame", blockId: item.id });
                      }
                    : undefined
                }
              >
                {safeImageSrc(item.image) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    data-slot="media"
                    src={safeImageSrc(item.image)}
                    alt={item.title}
                    onClick={
                      mode === "editor"
                        ? (event) => {
                            event.stopPropagation();
                            onSelect?.({ owner: "item", slot: "media", blockId: item.id });
                          }
                        : undefined
                    }
                  />
                ) : null}
                <h2
                  data-slot="title"
                  contentEditable={mode === "editor"}
                  suppressContentEditableWarning
                  onClick={
                    mode === "editor"
                      ? (event) => {
                          event.stopPropagation();
                          onSelect?.({ owner: "item", slot: "title", blockId: item.id });
                        }
                      : undefined
                  }
                  onBlur={
                    mode === "editor"
                      ? (event) => onEditItem?.(item.id, "title", event.currentTarget.textContent ?? "")
                      : undefined
                  }
                >
                  {item.title}
                </h2>
                <p
                  data-slot="text"
                  contentEditable={mode === "editor"}
                  suppressContentEditableWarning
                  onClick={
                    mode === "editor"
                      ? (event) => {
                          event.stopPropagation();
                          onSelect?.({ owner: "item", slot: "text", blockId: item.id });
                        }
                      : undefined
                  }
                  onBlur={
                    mode === "editor"
                      ? (event) => onEditItem?.(item.id, "text", event.currentTarget.textContent ?? "")
                      : undefined
                  }
                >
                  {item.text}
                </p>
                <div className="dxica-card-foot">
                  <span data-slot="sourceIcon" aria-hidden="true" />
                  <div data-slot="meta">{sourceLabel(item.sourceType)}</div>
                  <a data-slot="button" href={safeHref(item.url)} rel="noreferrer">
                    Open
                  </a>
                </div>
              </article>
            ))}
          </div>

          <footer data-page-slot="footer">
            {kind === "keyword" ? <p>Collected by DXICA from public sources</p> : null}
            {plan === "free" || !hideBadge ? (
              <p>
                <a href={appHref}>Made with DXICA</a>
              </p>
            ) : null}
            <p>
              <a data-report href="/remove">
                Report
              </a>
            </p>
          </footer>
        </div>
      </div>
    </div>
  );
}

function sourceLabel(sourceType: string) {
  const labels: Record<string, string> = {
    keyword: "Keyword",
    github: "GitHub",
    youtube: "YouTube",
    bluesky: "Bluesky",
    mastodon: "Mastodon",
    instagram: "Instagram",
    tiktok: "TikTok",
    x: "X",
    rss: "Feed",
    website: "Website",
  };
  return labels[sourceType] ?? sourceType;
}

function ExtraBlock({
  block,
  mode,
  onSelect,
}: {
  block: Block;
  mode: "editor" | "live";
  onSelect?: (next: { owner: string; slot: string; blockId?: string }) => void;
}) {
  const content = (block.content ?? {}) as { text?: string; href?: string; label?: string };
  return (
    <section
      data-block-id={block.id}
      data-block-type={block.type}
      data-slot="frame"
      onClick={mode === "editor" ? () => onSelect?.({ owner: block.type, slot: "frame", blockId: block.id }) : undefined}
    >
      {block.type === "text" || block.type === "quote" ? <p data-slot="text">{content.text || (block.type === "quote" ? "Quote" : "Text")}</p> : null}
      {block.type === "quote" ? <p data-slot="meta">{content.label || ""}</p> : null}
      {block.type === "link" || block.type === "social" || block.type === "embed" ? (
        <a data-slot="button" href={safeHref(content.href)} rel="noreferrer">
          {content.label || (block.type === "embed" ? "Play" : "Link")}
        </a>
      ) : null}
      {block.type === "gallery" || block.type === "video" ? <div data-slot="media" /> : null}
      {block.type === "video" ? <p data-slot="title">{content.label || "Video"}</p> : null}
      {block.type === "stats" ? (
        <>
          <p data-slot="title">{content.label || "0"}</p>
          <p data-slot="text">{content.text || "Stat"}</p>
        </>
      ) : null}
      {block.type === "divider" ? <hr /> : null}
      {block.type === "spacer" ? <div style={{ height: 32 }} /> : null}
    </section>
  );
}
