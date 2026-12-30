import { NextResponse } from "next/server";
import { z } from "zod";
import { boot } from "@/server/boot";
import { getOwnedPage, getPageBundle } from "@/server/dal/pages";
import { getOwner } from "@/server/owner";
import { addUserCard } from "@/server/persist";

const schema = z.object({
  url: z.string().url().refine((value) => /^https?:\/\//i.test(value)),
  title: z.string().trim().min(1).max(300),
  img: z.string().optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No draft." }, { status: 401 });
  const { id } = await context.params;
  const page = await getOwnedPage(id, owner);
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Use an http or https link." }, { status: 400 });
  const img = parsed.data.img && (/^https?:\/\//.test(parsed.data.img) || parsed.data.img.startsWith("/api/uploads/")) ? parsed.data.img : "";
  let by = "";
  try {
    by = new URL(parsed.data.url).hostname.replace(/^www\./, "");
  } catch {
    by = "";
  }
  await addUserCard(id, { url: parsed.data.url, title: parsed.data.title, img, by });
  return NextResponse.json(await getPageBundle(id, owner));
}
