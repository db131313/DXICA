import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { boot } from "@/server/boot";
import { getOwnedPage } from "@/server/dal/pages";
import { requireDb } from "@/server/db/holder";
import { sources } from "@/server/db/schema";
import { getOwner } from "@/server/owner";
import { runPageSearch } from "@/server/pipeline";
import { updatePageDesign } from "@/server/dal/pages";
import { LIMITS } from "@/config/limits";
import { hitLimit } from "@/server/rate-limit";
import { allowLocalServices } from "@/server/env";

const schema = z.object({ keywords: z.string().trim().min(1).max(120) });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No draft." }, { status: 401 });
  const { id } = await context.params;
  const page = await getOwnedPage(id, owner);
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Type keywords to search again." }, { status: 400 });
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const searchCap = allowLocalServices() ? LIMITS.searchesPerHourLocal : LIMITS.searchesPerHour;
  const ownerKey = owner.kind === "user" ? owner.userId : owner.tokenHash;
  const ipLimit = await hitLimit(`page-search-ip:${ip}`, searchCap, 3600_000);
  const ownerLimit = await hitLimit(`page-search-owner:${ownerKey}`, searchCap, 3600_000);
  if (!ipLimit.ok || !ownerLimit.ok) {
    return NextResponse.json({ error: "Search limit reached. Try again in an hour. Your page is still editable." }, { status: 429 });
  }
  await updatePageDesign(id, owner, { keywords: parsed.data.keywords, searchStatus: "running", searchMessage: "Searching" });
  const db = requireDb();
  const rows = await db.select().from(sources).where(eq(sources.pageId, id));
  const keyword = rows.find((row) => row.sourceType === "keyword");
  if (keyword) {
    await db.update(sources).set({ input: parsed.data.keywords }).where(eq(sources.id, keyword.id));
  }
  void runPageSearch(id);
  return NextResponse.json({ ok: true });
}
