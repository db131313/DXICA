/** What the big networks allow. Shared by the server, which must not read them, and the page, which may show their own players. */

/**
 * These networks forbid automated reading outside their official APIs, so our server never opens their pages or copies their
 * pictures. `safeFetch`, `fetchPublic` and `fetchJson` refuse these hosts, whoever asks. Do not add a way around it.
 */
const OFF_LIMITS = [
  ["Instagram", /(^|\.)(instagram|cdninstagram)\.com$/],
  ["Facebook", /(^|\.)(facebook|fb|fbsbx)\.com$|(^|\.)(fbcdn\.net|fb\.watch)$/],
  ["Threads", /(^|\.)threads\.(net|com)$/],
  ["TikTok", /(^|\.)tiktok(cdn|v)?(-[a-z]+)?\.(com|eu|us)$|(^|\.)(muscdn|ibyteimg|byteoversea)\.com$/],
  ["X", /(^|\.)(x|twitter|twimg)\.com$|(^|\.)t\.co$/],
  ["YouTube", /(^|\.)(youtube|youtube-nocookie|ytimg|ggpht)\.com$|(^|\.)youtu\.be$/],
  ["Pinterest", /(^|\.)pinterest\.([a-z]{2,3}|com?\.[a-z]{2})$|(^|\.)pinimg\.com$|(^|\.)pin\.it$/],
  ["LinkedIn", /(^|\.)(linkedin|licdn)\.com$|(^|\.)lnkd\.in$/],
  ["Reddit", /(^|\.)(reddit|redditmedia|redditstatic)\.com$|(^|\.)redd\.it$/],
] as const;

/** The network an address belongs to, if our server must leave it alone. */
export function offLimits(raw: string): string | null {
  if (!URL.canParse(raw)) return null;
  const host = new URL(raw).hostname.toLowerCase().replace(/\.$/, "");
  return OFF_LIMITS.find(([, pattern]) => pattern.test(host))?.[0] ?? null;
}

/** The network's own player or post box for an address. The visitor's browser loads it from the network. */
export function embedOf(raw: string): { src: string; network: string } | null {
  if (!URL.canParse(raw)) return null;
  const url = new URL(raw);
  const network = offLimits(raw);
  const path = (pattern: RegExp) => url.pathname.match(pattern)?.[1];
  if (network === "YouTube") {
    const id = /youtu\.be$/.test(url.hostname) ? path(/^\/([\w-]{11})/) : path(/^\/(?:shorts|embed|live)\/([\w-]{11})/) ?? url.searchParams.get("v")?.match(/^[\w-]{11}$/)?.[0];
    return id ? { network, src: `https://www.youtube-nocookie.com/embed/${id}` } : null;
  }
  if (network === "Instagram") {
    const id = path(/^(?:\/[\w.]+)?\/(?:p|reels?|tv)\/([\w-]+)/);
    return id ? { network, src: `https://www.instagram.com/p/${id}/embed/` } : null;
  }
  if (network === "X") {
    const id = path(/^\/\w+\/status\/(\d+)/);
    return id ? { network, src: `https://platform.twitter.com/embed/Tweet.html?id=${id}&dnt=true&theme=dark` } : null;
  }
  if (network === "Facebook" && /^\/[\w.-]+\/(posts|videos|photos|reels?)\/|^\/(reel\/\d|watch|permalink\.php|photo)/.test(url.pathname)) {
    const plugin = /\/(videos|reels?|watch)\b/.test(url.pathname) ? "video" : "post";
    return { network, src: `https://www.facebook.com/plugins/${plugin}.php?href=${encodeURIComponent(raw)}&show_text=${plugin === "post"}&width=500` };
  }
  return null;
}

/** Pages we may show inside ours. */
export const EMBED_HOSTS = ["https://www.youtube-nocookie.com", "https://www.instagram.com", "https://platform.twitter.com", "https://www.facebook.com"];
