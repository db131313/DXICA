import { describe, expect, it } from "vitest";
import { searchBudgetKeys } from "./search-limit";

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
});
