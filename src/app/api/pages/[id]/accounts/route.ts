import { revalidatePath } from "next/cache";
import { after, NextResponse } from "next/server";
import { z } from "zod";
import { accountKey } from "@/config/accounts";
import { LIMITS } from "@/config/limits";
import { boot } from "@/server/boot";
import { accountsOf, readAccounts, setAccounts } from "@/server/dal/accounts";
import { getOwnedPage, getPageBundle } from "@/server/dal/pages";
import { getOwner } from "@/server/owner";
import { claimSearchRun, prepareSearchRun, refreshPage } from "@/server/run-search";
import { takeSearchBudget } from "@/server/search-limit";

export const maxDuration = 60;

const bodySchema = z.object({ accounts: z.array(z.object({ platform: z.string().max(40), handle: z.string().max(300) })).max(LIMITS.accountsPerPage) });

/** Changes the accounts of a page. Only the added ones are read. The rest of the page stays as it is. */
export async function PUT(request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No draft." }, { status: 401 });
  const { id } = await context.params;
  const page = await getOwnedPage(id, owner);
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Check the names and try again." }, { status: 400 });
  const wanted = readAccounts(parsed.data.accounts);
  if (wanted.error) return NextResponse.json({ error: wanted.error }, { status: 400 });
  const had = new Set((await accountsOf(id)).map(accountKey));
  const adds = wanted.accounts.some((account) => !had.has(accountKey(account)));
  if (adds) {
    // Reading an account would end a search that is still running, and lose what it had yet to find.
    if (page.searchStatus === "running" && Date.now() - page.updatedAt.getTime() < LIMITS.searchTimeoutMs) return NextResponse.json({ error: "Still searching. Try again in a moment." }, { status: 409 });
    const budget = await takeSearchBudget(owner);
    if (!budget.ok) return NextResponse.json({ error: budget.error, limit: budget.limit }, { status: 429 });
  }
  const added = await setAccounts(id, wanted.accounts);
  if (added.length) {
    const run = prepareSearchRun(id);
    await claimSearchRun(id, run.id);
    after(() => refreshPage(id, "", { added, runId: run.id }));
  }
  if (page.handle) revalidatePath(`/${page.handle}`);
  return NextResponse.json(await getPageBundle(id, owner));
}
