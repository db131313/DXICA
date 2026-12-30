import { NextResponse } from "next/server";
import { z } from "zod";
import { detectSource } from "@/scraper";
import { boot } from "@/server/boot";
import { getOwnedPage } from "@/server/dal/pages";
import { requireDb } from "@/server/db/holder";
import { items, pages, sources } from "@/server/db/schema";
import { newId } from "@/server/ids";
import { getOwner, getSessionUser } from "@/server/owner";
import { runSource } from "@/server/pipeline";
import { eq } from "drizzle-orm";
import { placementForScore, scoreIdentity } from "@/scraper";
import { LIMITS } from "@/config/limits";
import { hitLimit } from "@/server/rate-limit";
import { allowLocalServices } from "@/server/env";

const schema = z.object({ input: z.string().trim().min(1).max(300) });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No draft." }, { status: 401 });
  const { id } = await context.params;
  const page = await getOwnedPage(id, owner);
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Enter a handle or URL." }, { status: 400 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const sourceCap = allowLocalServices() ? LIMITS.searchesPerHourLocal : LIMITS.searchesPerHour;
  const ownerKey = owner.kind === "user" ? owner.userId : owner.tokenHash;
  const ipLimit = await hitLimit(`source-ip:${ip}`, sourceCap, 3600_000);
  const ownerLimit = await hitLimit(`source-owner:${ownerKey}`, sourceCap, 3600_000);
  if (!ipLimit.ok || !ownerLimit.ok) {
    return NextResponse.json({ error: "Source limit reached. Try again in an hour." }, { status: 429 });
  }
  const detected = detectSource(parsed.data.input);
  if (!detected) return NextResponse.json({ error: "Could not read that handle or URL." }, { status: 400 });

  const user = await getSessionUser();
  const paid = detected.sourceType === "instagram" || detected.sourceType === "tiktok" || detected.sourceType === "x";
  if (paid && detected.sourceType === "x" && page.plan !== "pro") {
    return NextResponse.json({ error: "X is part of Pro.", pro: true }, { status: 402 });
  }
  const db = requireDb();
  const sourceId = newId("src");
  await db.insert(sources).values({
    id: sourceId,
    pageId: id,
    sourceType: detected.sourceType,
    input: parsed.data.input,
    handle: detected.handle,
    url: detected.url,
    pendingSignup: paid && !user,
    createdAt: new Date(),
  });

  await db.update(pages).set({ kind: "personal", updatedAt: new Date() }).where(eq(pages.id, id));
  const existing = await db.select().from(items).where(eq(items.pageId, id));
  const profile = page.profile as { name?: string };
  for (const row of existing) {
    const overrides = row.overrides as { pinned?: boolean; title?: string; text?: string };
    if (overrides.pinned || overrides.title || overrides.text) continue;
    if (row.sourceType !== "keyword") continue;
    const score = scoreIdentity(
      { title: row.title, text: row.text, url: row.url, author: row.author, fromOwnedHandle: false },
      {
        name: profile.name || page.keywords,
        handles: [detected.handle],
        sites: [detected.url],
        whatYouDo: page.whatYouDo,
        keywords: page.keywords,
      },
    );
    await db.update(items).set({ identityScore: score, placement: placementForScore(score) }).where(eq(items.id, row.id));
  }

  if (!(paid && !user)) {
    await runSource(sourceId);
  }
  return NextResponse.json({
    sourceId,
    sourceType: detected.sourceType,
    linkOnly: detected.linkOnly,
    pendingSignup: paid && !user,
  });
}
