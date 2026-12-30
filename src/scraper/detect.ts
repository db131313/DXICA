import type { SourceType } from "./types";

export type Detected = { sourceType: SourceType; handle: string; url: string; linkOnly: boolean };

const LINK_ONLY: { type: SourceType; test: RegExp; url: (handle: string) => string }[] = [
  { type: "link", test: /facebook\.com|fb\.com/i, url: (h) => `https://facebook.com/${h}` },
  { type: "link", test: /linkedin\.com/i, url: (h) => `https://linkedin.com/in/${h}` },
  { type: "link", test: /threads\.net/i, url: (h) => `https://threads.net/@${h}` },
  { type: "link", test: /pinterest\./i, url: (h) => `https://pinterest.com/${h}` },
  { type: "link", test: /snapchat\.com/i, url: (h) => `https://snapchat.com/add/${h}` },
  { type: "link", test: /reddit\.com/i, url: (h) => `https://reddit.com/user/${h}` },
  { type: "link", test: /discord\./i, url: (h) => h },
  { type: "link", test: /twitch\.tv/i, url: (h) => `https://twitch.tv/${h}` },
  { type: "link", test: /spotify\.com/i, url: (h) => h },
  { type: "link", test: /soundcloud\.com/i, url: (h) => `https://soundcloud.com/${h}` },
  { type: "link", test: /vimeo\.com/i, url: (h) => `https://vimeo.com/${h}` },
  { type: "link", test: /calendly\.com/i, url: (h) => `https://calendly.com/${h}` },
  { type: "link", test: /amazon\./i, url: (h) => h },
];

function bare(input: string): string {
  return input.trim().replace(/^@/, "");
}

export function detectSource(input: string): Detected | null {
  const value = input.trim();
  if (!value) return null;

  const rules: { type: SourceType; test: (v: string) => Detected | null }[] = [
    {
      type: "youtube",
      test: (v) => {
        const match = v.match(/(?:youtube\.com\/(?:@|channel\/|c\/)|youtu\.be\/)([A-Za-z0-9._-]+)/i);
        if (match) return { sourceType: "youtube", handle: match[1]!, url: `https://youtube.com/@${match[1]}`, linkOnly: false };
        return null;
      },
    },
    {
      type: "bluesky",
      test: (v) => {
        const match = v.match(/bsky\.app\/profile\/([^/\s]+)/i) || v.match(/^([a-z0-9.-]+\.bsky\.social)$/i);
        if (match) return { sourceType: "bluesky", handle: match[1]!, url: `https://bsky.app/profile/${match[1]}`, linkOnly: false };
        return null;
      },
    },
    {
      type: "mastodon",
      test: (v) => {
        const match = v.match(/@?([^@\s]+)@([a-z0-9.-]+\.[a-z]{2,})/i);
        if (match && !v.includes("://")) {
          return { sourceType: "mastodon", handle: `${match[1]}@${match[2]}`, url: `https://${match[2]}/@${match[1]}`, linkOnly: false };
        }
        return null;
      },
    },
    {
      type: "github",
      test: (v) => {
        const match = v.match(/github\.com\/([A-Za-z0-9-]+)/i);
        if (match) return { sourceType: "github", handle: match[1]!, url: `https://github.com/${match[1]}`, linkOnly: false };
        return null;
      },
    },
    {
      type: "instagram",
      test: (v) => {
        const match = v.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
        if (match) return { sourceType: "instagram", handle: match[1]!, url: `https://instagram.com/${match[1]}`, linkOnly: false };
        return null;
      },
    },
    {
      type: "tiktok",
      test: (v) => {
        const match = v.match(/tiktok\.com\/@([A-Za-z0-9._]+)/i);
        if (match) return { sourceType: "tiktok", handle: match[1]!, url: `https://tiktok.com/@${match[1]}`, linkOnly: false };
        return null;
      },
    },
    {
      type: "x",
      test: (v) => {
        const match = v.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]+)/i);
        if (match) return { sourceType: "x", handle: match[1]!, url: `https://x.com/${match[1]}`, linkOnly: false };
        return null;
      },
    },
    {
      type: "substack",
      test: (v) => {
        const match = v.match(/([a-z0-9-]+)\.substack\.com/i) || v.match(/substack\.com\/@([A-Za-z0-9._-]+)/i);
        if (match) return { sourceType: "substack", handle: match[1]!, url: `https://${match[1]}.substack.com`, linkOnly: false };
        return null;
      },
    },
    {
      type: "medium",
      test: (v) => {
        const match = v.match(/medium\.com\/@?([A-Za-z0-9._-]+)/i);
        if (match) return { sourceType: "medium", handle: match[1]!, url: `https://medium.com/@${match[1]}`, linkOnly: false };
        return null;
      },
    },
  ];

  for (const rule of rules) {
    const hit = rule.test(value);
    if (hit) return hit;
  }

  for (const platform of LINK_ONLY) {
    if (platform.test.test(value)) {
      const handle = bare(value.split("/").filter(Boolean).pop() ?? value);
      return { sourceType: "link", handle, url: value.startsWith("http") ? value : platform.url(handle), linkOnly: true };
    }
  }

  if (/^https?:\/\//i.test(value)) {
    return { sourceType: "website", handle: "", url: value, linkOnly: false };
  }

  if (/^(gh|github):/i.test(value)) {
    const handle = bare(value.split(":")[1] ?? "");
    return { sourceType: "github", handle, url: `https://github.com/${handle}`, linkOnly: false };
  }

  return null;
}
