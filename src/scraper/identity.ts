export type IdentityInput = {
  title?: string | null;
  text?: string | null;
  url?: string | null;
  author?: string | null;
  fromOwnedHandle: boolean;
};

export type IdentityProfile = {
  name: string;
  handles: string[];
  sites: string[];
  whatYouDo: string;
  keywords: string;
  feedback?: { domains?: Record<string, number>; keywords?: Record<string, number> };
};

function tokens(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((part) => part.length > 2);
}

function hostOf(url: string | undefined | null): string {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function scoreIdentity(item: IdentityInput, profile: IdentityProfile): number {
  if (item.fromOwnedHandle) return 1;

  const hay = `${item.title ?? ""} ${item.text ?? ""} ${item.author ?? ""} ${item.url ?? ""}`.toLowerCase();
  const name = profile.name.trim().toLowerCase();
  const nameMatch = Boolean(name) && hay.includes(name);

  const withoutName = name ? hay.split(name).join(" ") : hay;
  const handleHit = profile.handles.some((handle) => {
    const bare = handle.toLowerCase().replace(/^@/, "");
    if (!bare) return false;
    return withoutName.includes(`@${bare}`) || withoutName.includes(`/${bare}`) || new RegExp(`(^|[^a-z0-9])${bare.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z0-9]|$)`).test(withoutName);
  });
  const siteHit = profile.sites.some((site) => {
    const host = site.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0]?.toLowerCase();
    return Boolean(host) && hay.includes(host);
  });

  const nameParts = new Set(tokens(profile.name));
  const wanted = tokens(profile.whatYouDo).filter((token) => !nameParts.has(token));
  const overlap = wanted.filter((token) => hay.includes(token)).length;
  const overlapScore = wanted.length ? Math.min(1, overlap / Math.min(wanted.length, 4)) : 0;

  let score = 0;
  if (nameMatch) score += 0.45;
  if (handleHit || siteHit) score += 0.4;
  score += overlapScore * 0.3;

  if (nameMatch && !handleHit && !siteHit && overlapScore === 0) {
    score = Math.min(score, 0.6);
  }
  if (nameMatch && !handleHit && !siteHit) {
    score = Math.min(score, overlapScore === 0 ? 0.6 : 0.6 + overlapScore * 0.15);
  }

  const domain = hostOf(item.url);
  const domainAdj = profile.feedback?.domains?.[domain] ?? 0;
  score += domainAdj;

  for (const token of tokens(item.title ?? "")) {
    score += profile.feedback?.keywords?.[token] ?? 0;
  }

  return Math.max(0, Math.min(1, Number(score.toFixed(3))));
}

export function placementForScore(score: number): "page" | "review" | "discard" {
  if (score >= 0.75) return "page";
  if (score >= 0.4) return "review";
  return "discard";
}

export function applyFeedback(
  feedback: { domains?: Record<string, number>; keywords?: Record<string, number> },
  answer: "yes" | "no",
  item: { url?: string | null; title?: string | null },
) {
  const next = {
    domains: { ...(feedback.domains ?? {}) },
    keywords: { ...(feedback.keywords ?? {}) },
  };
  const delta = answer === "yes" ? 0.15 : -0.2;
  const domain = hostOf(item.url);
  if (domain) next.domains[domain] = (next.domains[domain] ?? 0) + delta;
  for (const token of tokens(item.title ?? "").slice(0, 4)) {
    next.keywords[token] = (next.keywords[token] ?? 0) + delta / 2;
  }
  return next;
}
