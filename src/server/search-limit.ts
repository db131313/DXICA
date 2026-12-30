import { LIMITS } from "@/config/limits";
import { env } from "@/server/env";
import type { Owner } from "@/server/owner";
import { hitLimit } from "@/server/rate-limit";

export type SearchLimitKind = "hourly" | "daily" | "monthly" | "serper-credits";

export const SEARCH_LIMIT_MESSAGES: Record<SearchLimitKind, string> = {
  hourly: "Hourly search limit reached.",
  daily: "Daily search cap reached.",
  monthly: "Monthly search budget reached.",
  "serper-credits": "Serper is out of credits.",
};

export function searchBudgetKeys(owner: Owner): { hourly: string; daily: string | null } {
  if (owner.kind === "user") return { hourly: `search-owner:${owner.userId}`, daily: null };
  return { hourly: `search-owner:${owner.tokenHash}`, daily: "search-anonymous-day" };
}

function searchCountLimitsOff(): boolean {
  return env().NODE_ENV === "development" || env().SEARCH_LIMITS_OFF === "true";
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
  if (!keys.daily) return { ok: true };
  const dailyCap = local ? LIMITS.anonymousDailySearchCapLocal : LIMITS.anonymousDailySearchCap;
  if (dailyCap <= 0) return { ok: true };
  const daily = await hitLimit(keys.daily, dailyCap, 86400_000);
  if (!daily.ok) return { ok: false, limit: "daily", error: SEARCH_LIMIT_MESSAGES.daily };
  return { ok: true };
}
