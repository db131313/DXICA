import { after, NextResponse } from "next/server";
import { z } from "zod";
import { boot } from "@/server/boot";
import { createDraftPage, getOwnedPage, latestDraftFor } from "@/server/dal/pages";
import { ensureDraftToken, getSessionUser } from "@/server/owner";
import { sha256 } from "@/server/ids";
import { takeSearchBudget } from "@/server/search-limit";
import { claimSearchRun, prepareSearchRun, searchPage } from "@/server/run-search";
import { requireDb } from "@/server/db/holder";
import { pages } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import { LIMITS } from "@/config/limits";
import { clearCards } from "@/server/persist";

export const maxDuration = 60;

/** Cards someone deleted stay deleted when the same words are searched again. */
const changed = (before: string, after: string) => before.trim().toLowerCase() !== after.trim().toLowerCase();

/** after() keeps the server alive until the search ends. Without it Netlify may stop the work once the reply is sent. */
async function startSearch(pageId: string, query: string, platform: string | undefined, runId: string) {
  await claimSearchRun(pageId, runId);
  after(() => searchPage(pageId, query, platform, runId));
}

const bodySchema = z.object({
  q: z.string().trim().min(1).max(300),
  platform: z.string().max(40).optional(),
  pageId: z.string().optional(),
});

export async function POST(request: Request) {
  await boot();
  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Type anything, or an @handle." }, { status: 400 });
  const user = await getSessionUser();
  const token = user ? null : await ensureDraftToken();
  const owner = user
    ? { kind: "user" as const, userId: user.userId, email: user.email }
    : { kind: "draft" as const, token: token!, tokenHash: sha256(token!) };
  const budget = await takeSearchBudget(owner);
  if (!budget.ok) {
    return NextResponse.json({ error: budget.error, limit: budget.limit }, { status: 429 });
  }

  let pageId = parsed.data.pageId;
  if (pageId) {
    const page = await getOwnedPage(pageId, owner);
    if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
    if (page.status === "published" && page.plan !== "pro") {
      const last = page.lastManualSearchAt?.getTime() ?? 0;
      if (Date.now() - last < 86400_000 / LIMITS.freeManualSearchPerDay) {
        return NextResponse.json({ error: "A free page can be searched again once a day." }, { status: 429 });
      }
    }
    const run = prepareSearchRun(pageId);
    await clearCards(pageId, changed(page.query, parsed.data.q));
    await requireDb()
      .update(pages)
      .set({ query: parsed.data.q, keywords: parsed.data.q, profile: { platform: parsed.data.platform ?? "" }, lastManualSearchAt: new Date(), updatedAt: new Date() })
      .where(eq(pages.id, pageId));
    await startSearch(pageId, parsed.data.q, parsed.data.platform, run.id);
    return NextResponse.json({ pageId });
  } else {
    const existing = await latestDraftFor(owner);
    if (existing && existing.status === "draft") {
      pageId = existing.id;
      const run = prepareSearchRun(pageId);
      await clearCards(pageId, changed(existing.query, parsed.data.q));
      await requireDb()
        .update(pages)
        .set({ query: parsed.data.q, keywords: parsed.data.q, profile: { platform: parsed.data.platform ?? "" }, pageTitle: parsed.data.q, updatedAt: new Date() })
        .where(eq(pages.id, pageId));
      await startSearch(pageId, parsed.data.q, parsed.data.platform, run.id);
      return NextResponse.json({ pageId });
    } else {
      pageId = (await createDraftPage({ query: parsed.data.q, platform: parsed.data.platform, owner })).pageId;
    }
  }

  const run = prepareSearchRun(pageId);
  await startSearch(pageId, parsed.data.q, parsed.data.platform, run.id);
  return NextResponse.json({ pageId });
}
