import { eq } from "drizzle-orm";
import { runSearch } from "@/search/run";
import { SEARCH_LIMIT_MESSAGES } from "./search-limit";
import { requireDb } from "./db/holder";
import { items, pages } from "./db/schema";
import { applyMixedOrder, saveFoundCards, setSearchState } from "./persist";

const running = new Set<string>();
const queued = new Map<string, { query: string; platform?: string; mode: "replace" | "refresh" }>();

export async function searchPage(pageId: string, query: string, platform?: string, mode: "replace" | "refresh" = "replace") {
  if (running.has(pageId)) {
    queued.set(pageId, { query, platform, mode });
    return;
  }
  running.add(pageId);
  try {
    await setSearchState(pageId, "running", "Searching");
    let count = 0;
    for await (const event of runSearch(query, { platform, skipCache: mode === "refresh" })) {
      if (event.type === "cards") {
        await saveFoundCards(pageId, event.cards, "refresh");
        if (mode === "replace") await applyMixedOrder(pageId, event.cards);
        const rows = await requireDb().select().from(items).where(eq(items.pageId, pageId));
        count = rows.filter((row) => !row.hidden).length;
        await setSearchState(pageId, "running", `${count} results`);
      } else if (event.type === "status") {
        await setSearchState(pageId, "running", event.message);
      } else if (event.type === "done") {
        const rows = await requireDb().select().from(items).where(eq(items.pageId, pageId));
        count = rows.filter((row) => !row.hidden).length;
        const failed = event.reports.filter((report) => !report.ok && !report.missingKey).map((report) => report.name);
        const blocked = event.note && (event.note.includes(SEARCH_LIMIT_MESSAGES.monthly) || event.note.includes(SEARCH_LIMIT_MESSAGES["serper-credits"]))
          ? event.note
          : "";
        const message = count
          ? `${count} results${event.note ? `. ${event.note}` : failed.length ? `. ${failed.join(" and ")} did not answer.` : ""}`
          : blocked
            ? blocked
            : failed.length
              ? `Could not reach ${failed.join(" or ")}. Check your connection and try again.`
              : "Nothing found. Try other words, or an @handle.";
        await setSearchState(pageId, blocked && !count ? "error" : "done", message);
        if (mode === "refresh" && count) {
          await requireDb().update(pages).set({ lastRefreshAt: new Date(), updatedAt: new Date() }).where(eq(pages.id, pageId));
        }
      }
    }
  } catch (error) {
    console.error("DXICA: search failed", error);
    await setSearchState(pageId, "error", "Search failed. Try again.");
  } finally {
    running.delete(pageId);
    const next = queued.get(pageId);
    if (next) {
      queued.delete(pageId);
      void searchPage(pageId, next.query, next.platform, next.mode);
    }
  }
}
