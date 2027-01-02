/** Search, scrape, and rate limits. Keep every number here. */

export const LIMITS = {
  searchesPerHour: 20,
  /** 0 turns the hourly per-visitor limit off. */
  searchesPerHourLocal: 0,
  searchCacheHours: 6,
  anonymousDailySearchCap: 200,
  /** 0 turns the daily cap off. */
  anonymousDailySearchCapLocal: 0,
  /** Searches one signed-in person may start in a day. */
  signedInDailySearchCap: 40,
  /** 0 turns the daily cap off. */
  signedInDailySearchCapLocal: 0,
  /** The most searches may cost in a calendar month. SCRAPE_MONTHLY_BUDGET_USD overrides it. */
  monthlyBudgetUsd: 10,
  /** Price of one Serper credit in the smallest pack. A request for up to 10 results costs one credit, and up to 100 costs two. */
  serperCreditUsd: 0.001,
  /** Newest posts read from one account. */
  accountPosts: 12,
  accountsPerPage: 11,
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
  /** The most cards one scheduled update may add. */
  newCardsPerUpdate: 20,
  /** An update that found no working source is tried again after this long. */
  refreshRetryHours: 24,
  checkNowPerHour: 1,
} as const;

export type PlanId = "free" | "pro";
