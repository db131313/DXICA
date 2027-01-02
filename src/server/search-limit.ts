import { LIMITS } from "@/config/limits";
import { env, isPublishedApp } from "@/server/env";
import type { Owner } from "@/server/owner";
import { onNetlify } from "@/server/platform";
import { hitLimit } from "@/server/rate-limit";

export type SearchLimitKind = "hourly" | "daily" | "monthly" | "serper-credits";

export const SEARCH_LIMIT_MESSAGES: Record<SearchLimitKind, string> = {
  hourly: "Hourly search limit reached.",
  daily: "Daily search cap reached.",
  monthly: "Monthly search budget reached.",
  "serper-credits": "Serper is out of credits.",
};

export function searchBudgetKeys(owner: Owner): { hourly: string; daily: string } {
  if (owner.kind === "user") return { hourly: `search-owner:${owner.userId}`, daily: `search-owner-day:${owner.userId}` };
  return { hourly: `search-owner:${owner.tokenHash}`, daily: "search-anonymous-day" };
}

/** Live published hosts keep hourly and daily caps. Preview and local may turn them off. */
export function livePublishedSite(): boolean {
  if (isPublishedApp()) return true;
  const context = process.env.CONTEXT;
  if (context) return context === "production";
  return onNetlify();
}

export function hourlyAndDailyLimitsOff(): boolean {
  if (livePublishedSite()) return false;
  if (process.env.SEARCH_LIMITS_OFF?.trim() === "true") return true;
  return (process.env.NODE_ENV ?? "development") === "development";
}

function searchCountLimitsOff(): boolean {
  return hourlyAndDailyLimitsOff();
}

export async function takeSearchBudget(owner: Owner): Promise<{ ok: true } | { ok: false; limit: SearchLimitKind; error: string }> {
  if (searchCountLimitsOff()) return { ok: true };
  const local = env().NODE_ENV !== "production";
  const hourlyCap = local ? LIMITS.searchesPerHourLocal : LIMITS.searchesPerHour;
  const keys = searchBudgetKeys(owner);
  if (hourlyCap > 0) {
    const hourly = await hitLimit(keys.hourly, hourlyCap, 3600_000);
    if (!hourly.ok) return { ok: false, limit: "hourly", error: SEARCH_LIMIT_MESSAGES.hourly };
  }
  const dailyCap = owner.kind === "user" ? (local ? LIMITS.signedInDailySearchCapLocal : LIMITS.signedInDailySearchCap) : local ? LIMITS.anonymousDailySearchCapLocal : LIMITS.anonymousDailySearchCap;
  if (dailyCap <= 0) return { ok: true };
  const daily = await hitLimit(keys.daily, dailyCap, 86400_000);
  if (!daily.ok) return { ok: false, limit: "daily", error: SEARCH_LIMIT_MESSAGES.daily };
  return { ok: true };
}
