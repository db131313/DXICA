import { NextResponse } from "next/server";
import { z } from "zod";
import { boot } from "@/server/boot";
import { getPageBundle, updatePageDesign } from "@/server/dal/pages";
import { getOwner } from "@/server/owner";
import { sanitizeCustomCss } from "@/styles/sanitize";

const patchSchema = z.object({
  keywords: z.string().max(120).optional(),
  whatYouDo: z.string().max(200).optional(),
  layout: z.string().optional(),
  themeId: z.string().optional(),
  design: z.record(z.string(), z.unknown()).optional(),
  profile: z.record(z.string(), z.unknown()).optional(),
  approveNewItems: z.boolean().optional(),
  hideFromSearch: z.boolean().optional(),
  hideBadge: z.boolean().optional(),
  customCss: z.string().max(20000).optional(),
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
  const parsed = patchSchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Check the fields and try again." }, { status: 400 });
  const patch = { ...parsed.data } as Record<string, unknown>;
  if (typeof parsed.data.customCss === "string") {
    patch.customCss = sanitizeCustomCss(parsed.data.customCss);
  }
  const page = await updatePageDesign(id, owner, patch);
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  return NextResponse.json({ page });
}
