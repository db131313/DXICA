import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidHandle } from "@/config/reserved";
import { boot } from "@/server/boot";
import { claimDraft, getOwnedPage } from "@/server/dal/pages";
import { requireDb } from "@/server/db/holder";
import { pages, pageVersions, sources } from "@/server/db/schema";
import { newId, sha256 } from "@/server/ids";
import { getOwner, getSessionUser, readDraftToken } from "@/server/owner";
import { runSource } from "@/server/pipeline";

const schema = z.object({
  handle: z.string().trim().toLowerCase(),
  rights: z.literal(true),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const { id } = await context.params;
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Confirm you have the right to publish this page, and choose a handle." }, { status: 400 });
  }
  if (!isValidHandle(parsed.data.handle)) {
    return NextResponse.json({ error: "Handles are 3 to 30 characters: letters, numbers and inner hyphens." }, { status: 400 });
  }
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in to publish.", needAuth: true }, { status: 401 });

  let owner = await getOwner();
  const token = await readDraftToken();
  if (token) {
    await claimDraft(id, sha256(token), user.userId);
  }
  owner = { kind: "user", userId: user.userId, email: user.email };
  const page = await getOwnedPage(id, owner);
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });

  const db = requireDb();
  const [taken] = await db.select().from(pages).where(eq(pages.handle, parsed.data.handle));
  if (taken && taken.id !== id) {
    return NextResponse.json({ error: "That handle is taken. Choose another." }, { status: 409 });
  }

  const pending = await db.select().from(sources).where(eq(sources.pageId, id));
  for (const source of pending) {
    if (source.pendingSignup) {
      await db.update(sources).set({ pendingSignup: false }).where(eq(sources.id, source.id));
      await runSource(source.id);
    }
  }

  const versionId = newId("ver");
  await db.insert(pageVersions).values({
    id: versionId,
    pageId: id,
    snapshot: {
      layout: page.layout,
      themeId: page.themeId,
      design: page.design,
      customCss: page.customCss,
      hideBadge: page.hideBadge,
    },
    createdAt: new Date(),
  });
  await db
    .update(pages)
    .set({
      handle: parsed.data.handle,
      status: "published",
      publishedVersionId: versionId,
      ownerUserId: user.userId,
      updatedAt: new Date(),
    })
    .where(eq(pages.id, id));
  const pagesHost = (process.env.PAGES_DOMAIN ?? "localhost:3000").split(":")[0] ?? "localhost";
  revalidatePath(`/sites/${parsed.data.handle}.${pagesHost}`);
  return NextResponse.json({ handle: parsed.data.handle, url: `http://${parsed.data.handle}.localhost:3000` });
}
