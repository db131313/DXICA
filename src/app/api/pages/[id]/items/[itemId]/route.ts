import { NextResponse } from "next/server";
import { z } from "zod";
import { boot } from "@/server/boot";
import { updateItemOverrides } from "@/server/dal/pages";
import { getOwner } from "@/server/owner";
import { safeImageSrc } from "@/lib/safe-url";

const schema = z.object({
  title: z.string().max(200).optional(),
  text: z.string().max(2000).optional(),
  image: z.string().max(500).optional(),
  hidden: z.boolean().optional(),
  pinned: z.boolean().optional(),
  order: z.number().int().min(0).max(500).optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string; itemId: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No draft." }, { status: 401 });
  const { id, itemId } = await context.params;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Check the fields and try again." }, { status: 400 });
  if (typeof parsed.data.image === "string" && !safeImageSrc(parsed.data.image)) {
    return NextResponse.json({ error: "Use an image URL or an uploaded image." }, { status: 400 });
  }
  const next = await updateItemOverrides(id, itemId, owner, parsed.data);
  if (!next) return NextResponse.json({ error: "Item not found." }, { status: 404 });
  return NextResponse.json({ overrides: next });
}
