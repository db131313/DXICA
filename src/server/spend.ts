import { eq, gte, sql } from "drizzle-orm";
import { requireDb } from "./db/holder";
import { scrapeRuns } from "./db/schema";
import { monthlyBudgetUsd } from "./env";
import { newId } from "./ids";

/** Every request that costs money goes through here. Nothing else may call Serper. */

export const BUDGET_ERROR = "Monthly search budget reached.";

export async function spentThisMonth(now = new Date()): Promise<number> {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [row] = await requireDb().select({ total: sql<number>`coalesce(sum(${scrapeRuns.costUsd}), 0)` }).from(scrapeRuns).where(gte(scrapeRuns.startedAt, start));
  return Number(row?.total ?? 0);
}

export async function budgetLeft(): Promise<boolean> {
  return (await spentThisMonth()) < monthlyBudgetUsd();
}

/**
 * Writes the most a request can cost before it is sent, so a request that is stopped, fails or runs at the same time as others
 * is always counted. `settle` replaces that with the real cost once it is known. Over the budget, nothing is sent.
 */
export async function paidRequest<T>(source: "serper", mostUsd: number, send: (settle: (costUsd: number) => void) => Promise<T>): Promise<T> {
  const db = requireDb();
  const id = newId("run");
  await db.insert(scrapeRuns).values({ id, sourceId: source, status: "running", costUsd: mostUsd, startedAt: new Date() });
  // The sum already holds this request. The margin is for rounding.
  if ((await spentThisMonth()) > monthlyBudgetUsd() + 1e-6) {
    await db.delete(scrapeRuns).where(eq(scrapeRuns.id, id));
    throw new Error(BUDGET_ERROR);
  }
  let costUsd = mostUsd;
  let status = "failed";
  try {
    const result = await send((real) => (costUsd = real));
    status = "ok";
    return result;
  } finally {
    await db.update(scrapeRuns).set({ costUsd, status, finishedAt: new Date() }).where(eq(scrapeRuns.id, id)).catch((error) => console.error("DXICA: could not save a cost", error));
  }
}
