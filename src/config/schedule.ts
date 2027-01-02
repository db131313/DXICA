/** How often a Pro page looks for new cards. Shared by the server, which runs updates, and the page, which shows the next date. */

export const REFRESH_EVERY = ["week", "2weeks", "month", "off"] as const;
export type RefreshEvery = (typeof REFRESH_EVERY)[number];

export const EVERY_NAME: Record<RefreshEvery, string> = { week: "Every week", "2weeks": "Every 2 weeks", month: "Every month", off: "Off" };
export const EVERY_SHORT: Record<RefreshEvery, string> = { week: "Updates weekly", "2weeks": "Updates every 2 weeks", month: "Updates monthly", off: "Updates off" };

type When = Date | string | null | undefined;
export type ScheduleFields = { refreshEvery: string; nextRefreshAt?: When; lastRefreshAt?: When; lastManualSearchAt?: When; createdAt: When };

const time = (value: When) => (value ? new Date(value).getTime() : 0);

export function isRefreshEvery(value: string): value is RefreshEvery {
  return (REFRESH_EVERY as readonly string[]).includes(value);
}

/** The next update counts from the last time the page looked for cards. `nextRefreshAt` only holds a claim or a retry. */
export function nextUpdateAt(page: ScheduleFields): Date | null {
  const every = isRefreshEvery(page.refreshEvery) ? page.refreshEvery : "week";
  if (every === "off") return null;
  if (page.nextRefreshAt) return new Date(page.nextRefreshAt);
  const from = new Date(Math.max(time(page.lastRefreshAt), time(page.lastManualSearchAt), time(page.createdAt)));
  if (every !== "month") return new Date(from.getTime() + (every === "week" ? 7 : 14) * 86400_000);
  const next = new Date(from);
  next.setUTCMonth(next.getUTCMonth() + 1);
  if (next.getUTCDate() !== from.getUTCDate()) next.setUTCDate(0); // January 31 is followed by February 28, not March 3.
  return next;
}

/** Google's "past week", "past 2 weeks" and "past month" filters, wide enough to cover the time since the last look. */
export function googleSince(last: When, now = Date.now()): string {
  const days = (now - time(last)) / 86400_000;
  if (days <= 7.5) return "qdr:w";
  if (days <= 14.5) return "qdr:w2";
  const months = Math.ceil((days - 1) / 31);
  return months <= 1 ? "qdr:m" : months <= 11 ? `qdr:m${months}` : "qdr:y";
}
