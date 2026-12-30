import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { applyFeedback } from "@/scraper";
import { boot } from "@/server/boot";
import { getOwnedPage } from "@/server/dal/pages";
import { requireDb } from "@/server/db/holder";
import { items, pages } from "@/server/db/schema";
import { getOwner } from "@/server/owner";

const schema = z.object({ itemId: z.string(), answer: z.enum(["yes", "no"]) });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No draft." }, { status: 401 });
  const { id } = await context.params;
  const page = await getOwnedPage(id, owner);
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Choose Yes or No." }, { status: 400 });
  const db = requireDb();
  const [item] = await db.select().from(items).where(and(eq(items.id, parsed.data.itemId), eq(items.pageId, id)));
  if (!item) return NextResponse.json({ error: "Item not found." }, { status: 404 });
  await db
    .update(items)
    .set({ placement: parsed.data.answer === "yes" ? "page" : "discard", updatedAt: new Date() })
    .where(eq(items.id, item.id));
  const feedback = applyFeedback(
    (page.identityFeedback ?? {}) as { domains?: Record<string, number>; keywords?: Record<string, number> },
    parsed.data.answer,
    item,
  );
  await db.update(pages).set({ identityFeedback: feedback, updatedAt: new Date() }).where(eq(pages.id, id));
  return NextResponse.json({ ok: true });
}
