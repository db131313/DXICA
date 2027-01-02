import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { boot } from "@/server/boot";
import { getOwnedPage, getPageBundle, updatePageDesign } from "@/server/dal/pages";
import { requireDb } from "@/server/db/holder";
import { items, pages } from "@/server/db/schema";
import { getOwner } from "@/server/owner";
import { REFRESH_EVERY } from "@/config/schedule";
import { sanitizeDesign } from "@/styles/registry";

const patchSchema = z.object({
  design: z.unknown().optional(),
  layout: z.string().optional(),
  pageTitle: z.string().max(120).optional(),
  styleTouched: z.boolean().optional(),
  refreshEvery: z.enum(REFRESH_EVERY).optional(),
  approveNewItems: z.boolean().optional(),
  cardOrder: z.array(z.string()).max(400).optional(),
  cards: z
    .array(
      z.object({
        id: z.string(),
        hidden: z.boolean().optional(),
        trashed: z.boolean().optional(),
        fresh: z.boolean().optional(),
        pending: z.boolean().optional(),
        sortOrder: z.number().optional(),
        overrides: z.record(z.string(), z.unknown()).optional(),
        styleOverrides: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .max(400)
    .optional(),
});

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No draft." }, { status: 401 });
  const { id } = await context.params;
  const bundle = await getPageBundle(id, owner);
  if (!bundle) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  return NextResponse.json(bundle);
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No draft." }, { status: 401 });
  const { id } = await context.params;
  const page = await getOwnedPage(id, owner);
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  const parsed = patchSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Check the fields and try again." }, { status: 400 });
  const design = parsed.data.design !== undefined ? sanitizeDesign(parsed.data.design) : undefined;
  await updatePageDesign(id, owner, {
    ...(design ? { design: design as unknown as Record<string, unknown>, layout: design.layout } : {}),
    ...(parsed.data.pageTitle !== undefined ? { pageTitle: parsed.data.pageTitle } : {}),
    ...(parsed.data.styleTouched !== undefined ? { styleTouched: parsed.data.styleTouched } : {}),
    ...(parsed.data.refreshEvery ? { refreshEvery: parsed.data.refreshEvery } : {}),
    ...(parsed.data.approveNewItems !== undefined ? { approveNewItems: parsed.data.approveNewItems } : {}),
    ...(parsed.data.cardOrder ? { cardOrder: parsed.data.cardOrder } : {}),
  });
  if (parsed.data.cards) {
    const db = requireDb();
    const rows = new Map((await db.select().from(items).where(eq(items.pageId, id))).map((row) => [row.id, row]));
    for (const card of parsed.data.cards) {
      const owned = rows.get(card.id);
      if (!owned) continue;
      await db
        .update(items)
        .set({
          ...(card.hidden !== undefined ? { hidden: card.hidden } : {}),
          ...(card.trashed !== undefined ? { trashedAt: card.trashed ? owned.trashedAt ?? new Date() : null } : {}),
          ...(card.fresh !== undefined ? { arrivedAt: card.fresh ? owned.arrivedAt ?? new Date() : null } : {}),
          ...(card.pending !== undefined ? { pendingApproval: card.pending } : {}),
          ...(card.sortOrder !== undefined ? { sortOrder: card.sortOrder } : {}),
          ...(card.overrides ? { overrides: card.overrides } : {}),
          ...(card.styleOverrides ? { styleOverrides: card.styleOverrides } : {}),
          updatedAt: new Date(),
        })
        .where(and(eq(items.id, card.id), eq(items.pageId, id)));
    }
  }
  if (page.handle) revalidatePath(`/${page.handle}`);
  return NextResponse.json(await getPageBundle(id, owner));
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No draft." }, { status: 401 });
  const { id } = await context.params;
  const page = await getOwnedPage(id, owner);
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  await requireDb().delete(pages).where(eq(pages.id, id));
  return NextResponse.json({ ok: true });
}
