import { and, eq, inArray } from "drizzle-orm";
import { PLATFORMS, accountKey, accountLabel, platformOf, readAccount, type Account } from "@/config/accounts";
import type { AccountResult, PageAccount } from "@/search/everything";
import { requireDb } from "../db/holder";
import { items, sources } from "../db/schema";
import { newId } from "../ids";

/** A page's accounts are its rows in `sources` whose type is a network. `cursor` holds when the account was last read. */
const NETWORKS = PLATFORMS.map((row) => row.id);

export async function accountsOf(pageId: string): Promise<PageAccount[]> {
  const rows = await requireDb().select().from(sources).where(and(eq(sources.pageId, pageId), inArray(sources.sourceType, NETWORKS)));
  return rows
    .map((row) => ({ platform: row.sourceType as Account["platform"], handle: row.handle, sourceId: row.id, since: row.cursor ? new Date(row.cursor) : undefined }))
    .sort((a, b) => NETWORKS.indexOf(a.platform) - NETWORKS.indexOf(b.platform));
}

/** Pages that follow at least one account. They can update without search words. */
export async function pagesWithAccounts(): Promise<Set<string>> {
  const rows = await requireDb().selectDistinct({ pageId: sources.pageId }).from(sources).where(inArray(sources.sourceType, NETWORKS));
  return new Set(rows.map((row) => row.pageId));
}

/** Checks names sent by the form. Returns the first problem in words the person can act on. */
export function readAccounts(rows: { platform: string; handle: string }[]): { accounts: Account[]; error?: string } {
  const accounts = new Map<string, Account>();
  for (const row of rows) {
    const { account, error } = readAccount(row.platform, row.handle);
    if (error) return { accounts: [], error: `${platformOf(row.platform)?.label ?? "Account"}: ${error}` };
    if (account) accounts.set(accountKey(account), account);
  }
  return { accounts: [...accounts.values()] };
}

/** Makes these the page's accounts. A removed account takes its cards with it. Returns the ones that were added. */
export async function setAccounts(pageId: string, wanted: Account[]): Promise<PageAccount[]> {
  const db = requireDb();
  const before = await accountsOf(pageId);
  const keep = new Set(wanted.map(accountKey));
  const gone = before.filter((row) => !keep.has(accountKey(row))).map((row) => row.sourceId);
  if (gone.length) {
    await db.delete(items).where(and(eq(items.pageId, pageId), inArray(items.sourceId, gone)));
    await db.delete(sources).where(and(eq(sources.pageId, pageId), inArray(sources.id, gone)));
  }
  const had = new Set(before.map(accountKey));
  const added = wanted.filter((account) => !had.has(accountKey(account))).map((account) => ({ ...account, sourceId: newId("src") }));
  if (added.length) {
    await db.insert(sources).values(
      added.map((account) => ({ id: account.sourceId, pageId, sourceType: account.platform, input: accountLabel(account), handle: account.handle, url: platformOf(account.platform)?.url(account.handle) ?? "", createdAt: new Date() })),
    );
  }
  return added;
}

/** Remembers how reading each account went. After a failure the last good date stays, so no post is missed. */
export async function saveAccountResults(results: AccountResult[]) {
  for (const { sourceId, error, readAt } of results) {
    await requireDb().update(sources).set(error ? { lastError: error } : { lastError: null, cursor: readAt.toISOString() }).where(eq(sources.id, sourceId));
  }
}
