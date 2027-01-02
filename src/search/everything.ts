import { platformOf, type Account } from "@/config/accounts";
import { accountLook, runSearch, searchSignal, type SearchEvent } from "./run";
import { postOf } from "./accounts";
import type { FoundCard, SourceReport } from "./types";

/** An account on a page. `since` is when it was last read, so an update only takes newer posts. */
export type PageAccount = Account & { sourceId: string; since?: Date };
export type AccountResult = { sourceId: string; error: string; readAt: Date };
export type PageSearchEvent = SearchEvent | { type: "account"; result: AccountResult };

/** Accounts take turns, newest post of each first, so one busy account does not push the others down. */
function takeTurns(groups: FoundCard[][]): FoundCard[] {
  const longest = Math.max(0, ...groups.map((group) => group.length));
  return Array.from({ length: longest }, (_, index) => groups.flatMap((group) => group[index] ?? [])).flat();
}

/** The words and the accounts of a page, looked up together. Account posts come first. Every "cards" event holds all cards so far. */
export async function* searchEverything(
  query: string,
  accounts: PageAccount[],
  options: { platform?: string; skipCache?: boolean; signal?: AbortSignal; since?: string } = {},
): AsyncGenerator<PageSearchEvent> {
  if (!accounts.length) {
    yield* runSearch(query, options);
    return;
  }
  const signal = searchSignal(options.signal);
  const posts = new Map<string, FoundCard[]>();
  const reports: SourceReport[] = [];
  const notes: string[] = [];
  const queue: PageSearchEvent[] = [];
  let words: FoundCard[] = [];
  let source = "";
  let wake = () => {};
  const send = (...events: PageSearchEvent[]) => {
    queue.push(...events);
    wake();
  };
  const together = (): SearchEvent => {
    const mine = takeTurns(accounts.map((account) => posts.get(account.sourceId) ?? []));
    const known = new Set(mine.map((card) => `${card.sourceType}:${card.externalId}`));
    // The search may find the same post again.
    const rest = words.filter((card) => !accounts.some((account) => known.has(`${account.platform}:${postOf(account.platform, card.url)?.id}`)));
    return { type: "cards", cards: [...mine, ...rest], source };
  };

  const readAccount = async (account: PageAccount) => {
    const readAt = new Date();
    const label = platformOf(account.platform)?.label ?? account.platform;
    const look = await accountLook(account, { signal, since: account.since, fresh: options.skipCache });
    source = label;
    if (look.cards.length) {
      posts.set(account.sourceId, look.cards.map((card) => ({ ...card, sourceId: account.sourceId })));
      send(together());
    }
    reports.push({ name: label, ok: !look.error, count: look.cards.length, error: look.error || undefined });
    if (look.error) notes.push(look.error);
    send({ type: "account", result: { sourceId: account.sourceId, error: look.error, readAt } });
  };
  const readWords = async () => {
    for await (const event of runSearch(query, options)) {
      if (event.type === "cards") {
        words = event.cards;
        source = event.source;
        send(together());
      } else if (event.type === "done") {
        reports.push(...event.reports);
        if (event.note) notes.push(event.note);
      } else send(event);
    }
  };

  let open = true;
  const work = Promise.all([...accounts.map(readAccount), ...(query.trim() ? [readWords()] : [])]).finally(() => {
    open = false;
    wake();
  });
  work.catch(() => undefined); // Awaited below. This only keeps an early failure from being reported as unhandled.
  while (open || queue.length) {
    const next = queue.shift();
    if (next) yield next;
    else await new Promise<void>((resolve) => {
      wake = resolve;
      if (!open || queue.length) resolve();
    });
  }
  await work;
  yield { type: "done", reports, note: [...new Set(notes)].join(" ") || undefined };
}
