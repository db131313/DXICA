import { afterEach, describe, expect, it } from "vitest";
import { LIMITS } from "@/config/limits";
import { SEARCH_LIMIT_MESSAGES, hourlyAndDailyLimitsOff, livePublishedSite, searchBudgetKeys } from "./search-limit";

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
      daily: "search-owner-day:user-1",
    });
  });

  it("keeps the cache, monthly budget, and raises the production hourly limit", () => {
    expect(LIMITS.searchesPerHour).toBe(20);
    expect(LIMITS.searchCacheHours).toBe(6);
    expect(LIMITS.monthlyBudgetUsd).toBe(10);
    expect(LIMITS.signedInDailySearchCap).toBe(40);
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

describe("preview search limits", () => {
  const keys = ["NODE_ENV", "SEARCH_LIMITS_OFF", "CURSOR_APP_ID", "CONTEXT"] as const;
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

  afterEach(() => {
    for (const key of keys) {
      const value = previous[key];
      if (value === undefined) delete process.env[key];
      else Object.assign(process.env, { [key]: value });
    }
  });

  it("turns hourly and daily caps off in preview when SEARCH_LIMITS_OFF is true", () => {
    Object.assign(process.env, { NODE_ENV: "production", SEARCH_LIMITS_OFF: "true" });
    delete process.env.CURSOR_APP_ID;
    delete process.env.CONTEXT;
    expect(livePublishedSite()).toBe(false);
    expect(hourlyAndDailyLimitsOff()).toBe(true);
  });

  it("keeps hourly and daily caps on the published site even if the flag is set", () => {
    Object.assign(process.env, { NODE_ENV: "production", SEARCH_LIMITS_OFF: "true", CURSOR_APP_ID: "app_live" });
    delete process.env.CONTEXT;
    expect(livePublishedSite()).toBe(true);
    expect(hourlyAndDailyLimitsOff()).toBe(false);
  });

  it("keeps hourly and daily caps on a production host", () => {
    Object.assign(process.env, { NODE_ENV: "production", CONTEXT: "production" });
    delete process.env.SEARCH_LIMITS_OFF;
    delete process.env.CURSOR_APP_ID;
    expect(hourlyAndDailyLimitsOff()).toBe(false);
  });
});
