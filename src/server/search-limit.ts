import { LIMITS } from "@/config/limits";
import { allowLocalServices } from "@/server/env";
import type { Owner } from "@/server/owner";
import { hitLimit } from "@/server/rate-limit";

export function searchBudgetKeys(owner: Owner): { hourly: string; daily: string | null } {
  if (owner.kind === "user") return { hourly: `search-owner:${owner.userId}`, daily: null };
  return { hourly: `search-owner:${owner.tokenHash}`, daily: "search-anonymous-day" };
}

export async function takeSearchBudget(owner: Owner): Promise<boolean> {
  const local = allowLocalServices();
  const hourlyCap = local ? LIMITS.searchesPerHourLocal : LIMITS.searchesPerHour;
  const keys = searchBudgetKeys(owner);
  const hourly = await hitLimit(keys.hourly, hourlyCap, 3600_000);
  if (!hourly.ok) return false;
  if (!keys.daily) return true;
  const dailyCap = local ? LIMITS.anonymousDailySearchCapLocal : LIMITS.anonymousDailySearchCap;
  const daily = await hitLimit(keys.daily, dailyCap, 86400_000);
  return daily.ok;
}
