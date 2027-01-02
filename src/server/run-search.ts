import { eq } from "drizzle-orm";
import { searchEverything, type AccountResult, type PageAccount } from "@/search/everything";
import { accountsOf, saveAccountResults } from "./dal/accounts";
import { SEARCH_LIMIT_MESSAGES } from "./search-limit";
import { GOOGLE_OFF } from "@/search/run";
import { requireDb } from "./db/holder";
import { items, pages } from "./db/schema";
import { newId } from "./ids";
import { applyMixedOrder, clearCards, saveFoundCards, setSearchState } from "./persist";
import type { FoundCard } from "@/search/types";

type PageRun = { id: string; controller: AbortController };

const globalRuns = globalThis as unknown as {
  dxicaPageRuns?: Map<string, PageRun>;
  dxicaPageLocks?: Map<string, Promise<void>>;
};

function pageRuns(): Map<string, PageRun> {
  if (!globalRuns.dxicaPageRuns) globalRuns.dxicaPageRuns = new Map();
  return globalRuns.dxicaPageRuns;
}

function pageLocks(): Map<string, Promise<void>> {
  if (!globalRuns.dxicaPageLocks) globalRuns.dxicaPageLocks = new Map();
  return globalRuns.dxicaPageLocks;
}

async function withPageLock<T>(pageId: string, work: () => Promise<T>): Promise<T> {
  const previous = pageLocks().get(pageId) ?? Promise.resolve();
  let release: () => void = () => undefined;
  const next = new Promise<void>((resolve) => {
    release = resolve;
  });
  pageLocks().set(pageId, previous.then(() => next));
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}

export function currentSearchRun(pageId: string): string | undefined {
  return pageRuns().get(pageId)?.id;
}

export function prepareSearchRun(pageId: string): PageRun {
  const previous = pageRuns().get(pageId);
  previous?.controller.abort();
  const next = { id: newId("search"), controller: new AbortController() };
  pageRuns().set(pageId, next);
  return next;
}

function isCurrent(pageId: string, runId: string): boolean {
  return pageRuns().get(pageId)?.id === runId;
}

/** Another server may have started a newer search for this page, so the database has the final say. */
export async function claimSearchRun(pageId: string, runId: string): Promise<void> {
  if (!isCurrent(pageId, runId)) return;
  await requireDb().update(pages).set({ searchRunId: runId, searchStatus: "running", searchMessage: "Searching" }).where(eq(pages.id, pageId));
}

async function stillCurrent(pageId: string, runId: string): Promise<boolean> {
  if (!isCurrent(pageId, runId)) return false;
  const [row] = await requireDb().select({ runId: pages.searchRunId }).from(pages).where(eq(pages.id, pageId));
  if (row?.runId === runId) return true;
  pageRuns().get(pageId)?.controller.abort();
  return false;
}

const showing = (row: typeof items.$inferSelect) => !row.hidden && !row.trashedAt && !row.pendingApproval;

/**
 * Looks for cards that are new since the last time. Nothing on the page changes until the search has ended,
 * and nothing already there is moved, restyled or removed. Returns false when no source answered, so it can be tried again.
 */
export async function refreshPage(pageId: string, query: string, options: { platform?: string; since?: string; ask?: boolean; runId?: string; /** Only these accounts, which the owner just added. */ added?: PageAccount[] } = {}): Promise<boolean> {
  const run = options.runId !== undefined && isCurrent(pageId, options.runId) ? pageRuns().get(pageId)! : prepareSearchRun(pageId);
  if (options.runId !== run.id) await claimSearchRun(pageId, run.id);
  let cards: FoundCard[] = [];
  let answered = false;
  let note = "";
  const results: AccountResult[] = [];
  try {
    for await (const event of searchEverything(query, options.added ?? (await accountsOf(pageId)), { platform: options.platform, skipCache: !options.added, since: options.since, signal: run.controller.signal })) {
      if (!(await stillCurrent(pageId, run.id))) return false;
      if (event.type === "cards") cards = event.cards;
      if (event.type === "account") results.push(event.result);
      if (event.type === "done") {
        answered = event.reports.some((report) => report.ok);
        note = event.note ?? "";
      }
    }
    answered ||= cards.length > 0;
    return await withPageLock(pageId, async () => {
      if (!(await stillCurrent(pageId, run.id))) return false;
      const added = await saveFoundCards(pageId, cards, "refresh", { ask: options.ask, asked: Boolean(options.added) });
      await saveAccountResults(results);
      if (options.added) {
        await setSearchState(pageId, "done", [added ? `${added} ${added === 1 ? "card" : "cards"} added.` : "", note].filter(Boolean).join(" ") || "Nothing new found.");
        return answered;
      }
      await setSearchState(pageId, answered ? "done" : "error", !answered ? "The update could not reach any source." : added ? `${added} new ${added === 1 ? "card" : "cards"}` : "Nothing new this time");
      if (answered) await requireDb().update(pages).set({ lastRefreshAt: new Date(), nextRefreshAt: null }).where(eq(pages.id, pageId));
      return answered;
    });
  } catch (error) {
    console.error("DXICA: update failed", error);
    if (await stillCurrent(pageId, run.id)) await setSearchState(pageId, "error", "The update failed.");
    return false;
  }
}

export async function searchPage(pageId: string, query: string, platform?: string, runId?: string) {
  const claimed = runId !== undefined;
  // A newer search replaced this one before it started.
  if (claimed && !isCurrent(pageId, runId)) return;
  const run = claimed ? pageRuns().get(pageId)! : prepareSearchRun(pageId);
  try {
    if (!claimed) await claimSearchRun(pageId, run.id);
    if (!(await stillCurrent(pageId, run.id))) return;
    await withPageLock(pageId, async () => {
      if (!(await stillCurrent(pageId, run.id))) return;
      await clearCards(pageId, false);
    });
    if (!(await stillCurrent(pageId, run.id))) return;
    await setSearchState(pageId, "running", "Searching");
    let count = 0;
    let googleNote = "";
    let finished = false;
    for await (const event of searchEverything(query, (await accountsOf(pageId)).map((account) => ({ ...account, since: undefined })), { platform, signal: run.controller.signal })) {
      if (!(await stillCurrent(pageId, run.id)) || run.controller.signal.aborted) return;
      if (event.type === "cards") {
        await withPageLock(pageId, async () => {
          if (!(await stillCurrent(pageId, run.id))) return;
          await saveFoundCards(pageId, event.cards, "replace");
          if (!(await stillCurrent(pageId, run.id))) return;
          await applyMixedOrder(pageId, event.cards);
          if (!(await stillCurrent(pageId, run.id))) return;
          const rows = await requireDb().select().from(items).where(eq(items.pageId, pageId));
          count = rows.filter(showing).length;
          await setSearchState(pageId, "running", googleNote ? `${count} results. ${googleNote}` : `${count} results`);
        });
      } else if (event.type === "account") {
        await saveAccountResults([event.result]);
      } else if (event.type === "status") {
        if (event.message.includes("Google search is off:")) googleNote = event.message.replace(/^Searching\.\s*/, "");
        await withPageLock(pageId, async () => {
          if (!(await stillCurrent(pageId, run.id))) return;
          await setSearchState(pageId, "running", event.message);
        });
      } else if (event.type === "done") {
        finished = true;
        await withPageLock(pageId, async () => {
          if (!(await stillCurrent(pageId, run.id))) return;
          const rows = await requireDb().select().from(items).where(eq(items.pageId, pageId));
          count = rows.filter(showing).length;
          const failed = event.reports.filter((report) => !report.ok && !report.missingKey).map((report) => report.name);
          const googleOff = event.note && Object.values(GOOGLE_OFF).some((message) => event.note!.includes(message)) ? event.note : "";
          const blocked = event.note && (event.note.includes(SEARCH_LIMIT_MESSAGES.monthly) || event.note.includes(SEARCH_LIMIT_MESSAGES["serper-credits"]) || Boolean(googleOff))
            ? event.note
            : "";
          const message = count
            ? `${count} results${event.note ? `. ${event.note}` : failed.length ? `. ${failed.join(" and ")} did not answer.` : ""}`
            : blocked || (event.note && event.reports.some((report) => !report.ok && report.error && event.note!.includes(report.error)))
              ? event.note!
              : failed.length
                ? `Could not reach ${failed.join(" or ")}. Check your connection and try again.`
                : "Nothing found. Try other words, or an @handle.";
          await setSearchState(pageId, blocked && !count && !googleOff ? "error" : "done", message);
        });
      }
    }
    if (!finished && (await stillCurrent(pageId, run.id))) {
      // The time limit ended the search. Keep what was found instead of leaving the page searching forever.
      await setSearchState(pageId, count ? "done" : "error", count ? `${count} results` : "The search took too long. Try again.");
    }
  } catch (error) {
    if (!(await stillCurrent(pageId, run.id)) || run.controller.signal.aborted) return;
    console.error("DXICA: search failed", error);
    await setSearchState(pageId, "error", "Search failed. Try again.");
  }
}
