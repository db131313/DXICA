/** Search, scrape, and rate limits. Keep every number here. */

export const LIMITS = {
  searchesPerHour: 20,
  /** 0 turns the hourly per-visitor limit off. */
  searchesPerHourLocal: 0,
  searchCacheHours: 6,
  anonymousDailySearchCap: 200,
  /** 0 turns the daily cap off. */
  anonymousDailySearchCapLocal: 0,
  paidSearchesPerDay: 200,
  monthlyBudgetUsd: 50,
  serperCallUsd: 0.001,
  apifyRunUsd: 0.05,
  uploadMaxBytes: 5 * 1024 * 1024,
  unclaimedDraftDays: 7,
  fetchTimeoutMs: 12_000,
  imageFetchTimeoutMs: 10_000,
  fetchMaxBytes: 5 * 1024 * 1024,
  imageMaxBytes: 25 * 1024 * 1024,
  maxRedirects: 5,
  perHostIntervalMs: 250,
  imageFetchConcurrency: 6,
  searchTimeoutMs: 90_000,
  /** Netlify ends a request at 60 seconds. Stop first, so results found so far are kept. */
  searchTimeoutNetlifyMs: 45_000,
  keywordImageLimit: 40,
  keywordImageFetch: 100,
  mixedFirstScreen: 18,
  domainAliasLimit: 45,
  domainAliasWarnAt: 45,
  proGraceDays: 7,
  freeManualSearchPerDay: 1,
  signInPerHour: 20,
  publishPerHour: 10,
  uploadPerHour: 20,
  reportPerHour: 8,
  refresh: {
    free: { feedsHours: null, otherHours: null },
    pro: { feedsHours: 1, otherHours: 24 },
  },
} as const;

export type PlanId = "free" | "pro";

export function refreshIntervalMs(plan: PlanId, sourceType: string): number | null {
  if (plan !== "pro") return null;
  const hours = sourceType === "rss" || sourceType === "feed" ? LIMITS.refresh.pro.feedsHours : LIMITS.refresh.pro.otherHours;
  return hours * 60 * 60 * 1000;
}
