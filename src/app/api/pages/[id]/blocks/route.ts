import { NextResponse } from "next/server";
import { z } from "zod";
import { boot } from "@/server/boot";
import { getOwnedPage } from "@/server/dal/pages";
import { requireDb } from "@/server/db/holder";
import { blocks } from "@/server/db/schema";
import { newId } from "@/server/ids";
import { getOwner } from "@/server/owner";
import { BLOCK_TYPES } from "@/styles/registry";

const schema = z.object({ type: z.enum(BLOCK_TYPES) });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No draft." }, { status: 401 });
  const { id } = await context.params;
  const page = await getOwnedPage(id, owner);
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Unknown block." }, { status: 400 });
  const db = requireDb();
  const blockId = newId("blk");
  await db.insert(blocks).values({
    id: blockId,
    pageId: id,
    type: parsed.data.type,
    sortOrder: 10,
    content: parsed.data.type === "text" ? { text: "New text" } : parsed.data.type === "link" ? { href: "https://example.com", label: "Link" } : {},
    styles: {},
    createdAt: new Date(),
  });
  return NextResponse.json({ id: blockId });
}
