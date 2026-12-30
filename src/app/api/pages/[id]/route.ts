import { NextResponse } from "next/server";
import { z } from "zod";
import { boot } from "@/server/boot";
import { getPageBundle, updatePageDesign } from "@/server/dal/pages";
import { getOwner } from "@/server/owner";
import { sanitizeCustomCss } from "@/styles/sanitize";
import { sanitizeDesign } from "@/styles/css-safe";
import { safeImageSrc } from "@/lib/safe-url";
import { LAYOUTS } from "@/styles/types";
import { THEMES } from "@/styles/themes";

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
  if (parsed.data.design) {
    patch.design = sanitizeDesign(parsed.data.design);
  }
  if (typeof parsed.data.layout === "string" && !LAYOUTS.includes(parsed.data.layout as (typeof LAYOUTS)[number])) {
    return NextResponse.json({ error: "Choose a layout from the list." }, { status: 400 });
  }
  if (typeof parsed.data.themeId === "string") {
    const known = THEMES.some((theme) => theme.id === parsed.data.themeId) || /^shuffle-\d+$/.test(parsed.data.themeId);
    if (!known) return NextResponse.json({ error: "Choose a theme from the list." }, { status: 400 });
  }
  if (parsed.data.profile) {
    const profile = { ...parsed.data.profile };
    if (typeof profile.avatarUrl === "string") {
      const avatar = safeImageSrc(profile.avatarUrl);
      if (!avatar) return NextResponse.json({ error: "Use an image URL or an uploaded image." }, { status: 400 });
      profile.avatarUrl = avatar;
    }
    patch.profile = profile;
  }
  const page = await updatePageDesign(id, owner, patch);
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  return NextResponse.json({ page });
}
