export type QueryKind = "keyword" | "handle" | "profile" | "url" | "mixed";

export type ParsedQuery = {
  raw: string;
  kind: QueryKind;
  parts: ParsedPart[];
};

export type ParsedPart =
  | { type: "keyword"; value: string }
  | { type: "handle"; value: string; platform?: string }
  | { type: "profile"; value: string; platform: string; url: string }
  | { type: "url"; value: string };

const PROFILE_HOSTS: Record<string, string> = {
  "bsky.app": "bluesky",
  "instagram.com": "instagram",
  "www.instagram.com": "instagram",
  "tiktok.com": "tiktok",
  "www.tiktok.com": "tiktok",
  "x.com": "x",
  "twitter.com": "x",
  "www.twitter.com": "x",
  "youtube.com": "youtube",
  "www.youtube.com": "youtube",
  "pinterest.com": "pinterest",
  "www.pinterest.com": "pinterest",
  "reddit.com": "reddit",
  "www.reddit.com": "reddit",
  "github.com": "github",
  "mastodon.social": "mastodon",
};

function isSplitPart(part: ParsedPart): boolean {
  return part.type === "handle" || part.type === "profile" || part.type === "url";
}

export function parseQuery(raw: string): ParsedQuery {
  const value = raw.trim();
  const chunks = value.split(",").map((part) => part.trim()).filter(Boolean);
  const parsedChunks = chunks.map(parsePart);
  const shouldSplit = parsedChunks.some(isSplitPart);
  const parts: ParsedPart[] = [];
  if (!shouldSplit) {
    const joined = parsedChunks.map((part) => part.value).join(" ").replace(/\s+/g, " ").trim();
    if (joined) parts.push({ type: "keyword", value: joined });
  } else {
    const words: string[] = [];
    for (const part of parsedChunks) {
      if (part.type === "keyword") words.push(part.value);
      else parts.push(part);
    }
    const joined = words.join(" ").replace(/\s+/g, " ").trim();
    if (joined) parts.unshift({ type: "keyword", value: joined });
  }
  const kind: QueryKind =
    parts.length > 1
      ? "mixed"
      : parts[0]?.type === "handle"
        ? "handle"
        : parts[0]?.type === "profile"
          ? "profile"
          : parts[0]?.type === "url"
            ? "url"
            : "keyword";
  return { raw: value, kind, parts };
}

function parsePart(value: string): ParsedPart {
  if (value.startsWith("@") && !value.includes(" ")) {
    return { type: "handle", value: value.slice(1) };
  }
  if (/^https?:\/\//i.test(value)) {
    try {
      const url = new URL(value);
      const platform = PROFILE_HOSTS[url.hostname.toLowerCase()];
      if (platform) {
        const handle = handleFromProfile(platform, url);
        if (handle) return { type: "profile", value: handle, platform, url: url.toString() };
      }
      return { type: "url", value: url.toString() };
    } catch {
      return { type: "keyword", value };
    }
  }
  return { type: "keyword", value };
}

function handleFromProfile(platform: string, url: URL): string | null {
  const parts = url.pathname.split("/").filter(Boolean);
  if (platform === "bluesky" && parts[0] === "profile" && parts[1]) return parts[1];
  if (platform === "tiktok" && parts[0]?.startsWith("@")) return parts[0].slice(1);
  if (platform === "youtube" && (parts[0]?.startsWith("@") || parts[0] === "channel" || parts[0] === "c" || parts[0] === "user")) {
    return (parts[0].startsWith("@") ? parts[0].slice(1) : parts[1]) ?? null;
  }
  if (platform === "reddit" && (parts[0] === "user" || parts[0] === "u") && parts[1]) return parts[1];
  if (platform === "github" && parts[0] && !["features", "topics", "orgs"].includes(parts[0])) return parts[0];
  if (["instagram", "x", "pinterest"].includes(platform) && parts[0] && !["p", "reel", "status", "explore"].includes(parts[0])) {
    return parts[0].replace(/^@/, "");
  }
  if (platform === "mastodon" && parts[0]?.startsWith("@")) return parts[0].slice(1);
  return null;
}

export const HANDLE_PLATFORMS = [
  { id: "bluesky", label: "Bluesky" },
  { id: "instagram", label: "Instagram" },
  { id: "tiktok", label: "TikTok" },
  { id: "x", label: "X" },
  { id: "youtube", label: "YouTube" },
  { id: "github", label: "GitHub" },
  { id: "mastodon", label: "Mastodon" },
  { id: "pinterest", label: "Pinterest" },
  { id: "reddit", label: "Reddit" },
] as const;
