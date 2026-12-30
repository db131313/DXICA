/** Refresh, scrape, and rate limits. Keep every number here. */

export const LIMITS = {
  searchesPerHour: 5,
  searchesPerHourLocal: 60,
  searchCacheHours: 6,
  anonymousDailySearchCap: 40,
  anonymousDailySearchCapLocal: 400,
  uploadMaxBytes: 5 * 1024 * 1024,
  unclaimedDraftDays: 7,
  freeIdlePauseDays: 60,
  sourcePauseAfterFailures: 5,
  fetchTimeoutMs: 10_000,
  fetchMaxBytes: 5 * 1024 * 1024,
  maxRedirects: 5,
  perHostIntervalMs: 1000,
  keywordPageSize: 24,
  paidItemLimit: 12,
  cronEveryMinutes: 15,
  domainCheckHours: 72,
  proGraceDays: 7,
  refresh: {
    free: {
      feeds: "daily",
      socialPaid: "weekly",
      x: "never",
      mentions: "weekly",
      manualPerDay: 1,
    },
    pro: {
      feeds: "hourly",
      socialPaid: "daily",
      x: "daily",
      mentions: "daily",
      manualPerDay: 10,
    },
  },
} as const;

export type PlanId = "free" | "pro";

export function refreshIntervalMs(plan: PlanId, sourceType: string): number | null {
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  const paid = sourceType === "instagram" || sourceType === "tiktok";
  if (sourceType === "x") {
    return plan === "pro" ? day : null;
  }
  if (sourceType === "keyword" || sourceType === "mentions") {
    return plan === "pro" ? day : 7 * day;
  }
  if (paid) {
    return plan === "pro" ? day : 7 * day;
  }
  return plan === "pro" ? hour : day;
}
