import { describe, expect, it } from "vitest";
import { LIMITS } from "@/config/limits";
import { SEARCH_LIMIT_MESSAGES, searchBudgetKeys } from "./search-limit";

describe("search budget", () => {
  it("does not key the limit on a forwarded address", () => {
    const first = searchBudgetKeys({ kind: "draft", token: "a", tokenHash: "hash-a" });
    const second = searchBudgetKeys({ kind: "draft", token: "b", tokenHash: "hash-b" });
    expect(first.hourly).toBe("search-owner:hash-a");
    expect(first.daily).toBe("search-anonymous-day");
    expect(second.daily).toBe(first.daily);
    expect(JSON.stringify(first)).not.toContain("forwarded");
  });

  it("keeps a signed-in search on the account", () => {
    expect(searchBudgetKeys({ kind: "user", userId: "user-1", email: "a@example.com" })).toEqual({
      hourly: "search-owner:user-1",
      daily: null,
    });
  });

  it("keeps the cache, monthly budget, and raises the production hourly limit", () => {
    expect(LIMITS.searchesPerHour).toBe(20);
    expect(LIMITS.searchCacheHours).toBe(6);
    expect(LIMITS.monthlyBudgetUsd).toBe(50);
    expect(LIMITS.searchesPerHourLocal).toBe(0);
    expect(LIMITS.anonymousDailySearchCap).toBe(200);
    expect(LIMITS.anonymousDailySearchCapLocal).toBe(0);
  });

  it("names each limit a blocked search can hit", () => {
    expect(SEARCH_LIMIT_MESSAGES.hourly).toBe("Hourly search limit reached.");
    expect(SEARCH_LIMIT_MESSAGES.daily).toBe("Daily search cap reached.");
    expect(SEARCH_LIMIT_MESSAGES.monthly).toBe("Monthly search budget reached.");
    expect(SEARCH_LIMIT_MESSAGES["serper-credits"]).toBe("Serper is out of credits.");
  });
});
