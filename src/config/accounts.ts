import { offLimits } from "./networks";

/** The networks a page can follow by name. Shared by the form, which checks names as they are typed, and the server. */

type Platform = {
  id: string;
  label: string;
  host: string;
  hint: string;
  /** What a name may look like, without the @. */
  name: RegExp;
  /** Finds the name in a pasted profile address. */
  path: RegExp;
  url: (handle: string) => string;
  /** True when the network lets us read public posts by name. The others get a card that links to the profile. */
  posts: boolean;
};

export const PLATFORMS = [
  { id: "youtube", label: "YouTube", host: "youtube.com", hint: "@yourchannel", name: /^(UC[\w-]{22}|[\p{L}\p{N}_.·-]{3,30})$/u, path: /^\/(?:@|channel\/|c\/|user\/)?([^/]+)/, url: (h) => `https://www.youtube.com/${/^UC[\w-]{22}$/.test(h) ? `channel/${h}` : `@${h}`}`, posts: true },
  { id: "instagram", label: "Instagram", host: "instagram.com", hint: "@yourname", name: /^[\w.]{1,30}$/, path: /^\/([^/]+)/, url: (h) => `https://www.instagram.com/${h}/`, posts: false },
  { id: "tiktok", label: "TikTok", host: "tiktok.com", hint: "@yourname", name: /^[\w.]{2,24}$/, path: /^\/@([^/]+)/, url: (h) => `https://www.tiktok.com/@${h}`, posts: false },
  { id: "x", label: "X", host: "x.com", hint: "@yourname", name: /^\w{1,15}$/, path: /^\/([^/]+)/, url: (h) => `https://x.com/${h}`, posts: false },
  { id: "facebook", label: "Facebook", host: "facebook.com", hint: "Name of a public page", name: /^[\w.-]{2,60}$/, path: /^\/([^/]+)/, url: (h) => `https://www.facebook.com/${h}`, posts: false },
  { id: "threads", label: "Threads", host: "threads.net", hint: "@yourname", name: /^[\w.]{1,30}$/, path: /^\/@([^/]+)/, url: (h) => `https://www.threads.net/@${h}`, posts: false },
  { id: "pinterest", label: "Pinterest", host: "pinterest.com", hint: "@yourname", name: /^\w{3,30}$/, path: /^\/([^/]+)/, url: (h) => `https://www.pinterest.com/${h}/`, posts: false },
  { id: "bluesky", label: "Bluesky", host: "bsky.app", hint: "@yourname.bsky.social", name: /^[a-z\d-]+(\.[a-z\d-]+)*$/i, path: /^\/profile\/([^/]+)/, url: (h) => `https://bsky.app/profile/${h.includes(".") ? h : `${h}.bsky.social`}`, posts: true },
  { id: "mastodon", label: "Mastodon", host: "mastodon.social", hint: "@you@server", name: /^\w+(@[a-z\d-]+(\.[a-z\d-]+)+)?$/i, path: /^\/@([^/]+)/, url: (h) => `https://${h.split("@")[1] ?? "mastodon.social"}/@${h.split("@")[0]}`, posts: true },
  { id: "github", label: "GitHub", host: "github.com", hint: "@yourname", name: /^[a-z\d-]{1,39}$/i, path: /^\/([^/]+)/, url: (h) => `https://github.com/${h}`, posts: true },
  { id: "site", label: "Website or blog", host: "", hint: "yoursite.com", name: /^https?:\/\/[^\s/]+\.[^\s/]+/i, path: /^$/, url: (h) => h, posts: true },
] as const satisfies readonly Platform[];

export type PlatformId = (typeof PLATFORMS)[number]["id"];
export type Account = { platform: PlatformId; handle: string };

/** Shown first. The rest are behind "More". */
export const MAIN_PLATFORMS = 4;

const OTHER_HOSTS: Record<string, string> = { "youtu.be": "youtube.com", "twitter.com": "x.com", "fb.com": "facebook.com", "threads.com": "threads.net" };
/** First words of an address that are pages of the network itself, not people. */
const NOT_PEOPLE = new Set(["p", "reel", "reels", "explore", "stories", "watch", "shorts", "playlist", "results", "feed", "pin", "search", "status", "i", "home", "profile.php", "groups", "share", "topics", "orgs"]);

export function platformOf(id: string) {
  return PLATFORMS.find((row) => row.id === id);
}

export function accountKey(account: { platform: string; handle: string }): string {
  return `${account.platform}:${account.handle.toLowerCase()}`;
}

export function accountLabel(account: { platform: string; handle: string }): string {
  return account.platform === "site" ? account.handle.replace(/^https?:\/\/(www\.)?|\/$/g, "") : account.platform === "youtube" && /^UC[\w-]{22}$/.test(account.handle) ? "YouTube channel" : `@${account.handle}`;
}

/** Turns "@name", "name" or a pasted profile address into an account. An empty field is not an account and not an error. */
export function readAccount(platform: string, raw: string): { account?: Account; error?: string } {
  const row: Platform | undefined = platformOf(platform);
  let value = raw.trim();
  if (!row) return { error: "That network is not supported." };
  if (!value) return {};
  if (row.id === "site") {
    if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
    const network = offLimits(value);
    if (network) return { error: `Add ${network} with its own field.` };
    return row.name.test(value) && URL.canParse(value) ? { account: { platform: "site", handle: value } } : { error: "Use an address like yoursite.com." };
  }
  const address = /^https?:\/\//i.test(value) ? value : /^(www\.|m\.)?[a-z\d-]+\.[a-z]+\/./i.test(value) ? `https://${value}` : "";
  if (address) {
    if (!URL.canParse(address)) return { error: "That address does not work." };
    const url = new URL(address);
    const host = url.hostname.toLowerCase().replace(/^(www|m|mobile)\./, "");
    const home = OTHER_HOSTS[host] ?? host;
    if (home !== row.host && row.id !== "mastodon") {
      const other = PLATFORMS.find((item) => item.host && item.host === home);
      return { error: other ? `That is a ${other.label} address.` : `That is not a ${row.label} address.` };
    }
    let found = "";
    try {
      found = decodeURIComponent(url.pathname.match(row.path)?.[1] ?? "");
    } catch {
      /* a broken address has no name in it */
    }
    if (!found || NOT_PEOPLE.has(found.toLowerCase())) return { error: "Use the address of the profile, not of a post." };
    value = row.id === "mastodon" && home !== "mastodon.social" && !found.includes("@") ? `${found}@${home}` : found;
  }
  value = value.replace(/^@/, "");
  if (!row.name.test(value)) return { error: /\s/.test(value) ? "Use the name after the @, without spaces." : `That does not look like a ${row.label} name.` };
  return { account: { platform: row.id as PlatformId, handle: value } };
}
