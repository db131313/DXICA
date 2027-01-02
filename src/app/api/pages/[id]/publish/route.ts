import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isValidHandle } from "@/config/reserved";
import { boot } from "@/server/boot";
import { claimDraft, getOwnedPage } from "@/server/dal/pages";
import { requireDb } from "@/server/db/holder";
import { pages } from "@/server/db/schema";
import { paidPlan } from "@/server/services/billing";
import { getSessionUser, readDraftToken } from "@/server/owner";
import { sha256 } from "@/server/ids";
import { hitLimit } from "@/server/rate-limit";

const bodySchema = z.object({
  handle: z.string().trim().toLowerCase(),
  rights: z.literal(true),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const session = await getSessionUser();
  if (!session) return NextResponse.json({ error: "Create an account to publish." }, { status: 401 });
  const limit = await hitLimit(`publish:${session.userId}`, 10, 3600_000);
  if (!limit.ok) return NextResponse.json({ error: "Publish limit reached. Try again later." }, { status: 429 });
  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Pick a name and confirm you can publish this page." }, { status: 400 });
  if (!isValidHandle(parsed.data.handle)) return NextResponse.json({ error: "Use 3 to 30 letters, numbers or hyphens." }, { status: 400 });
  const { id } = await context.params;
  const draftToken = await readDraftToken();
  if (draftToken) await claimDraft(id, sha256(draftToken), session.userId);
  const page = await getOwnedPage(id, { kind: "user", userId: session.userId, email: session.email });
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  const db = requireDb();
  const [taken] = await db.select().from(pages).where(eq(pages.handle, parsed.data.handle));
  if (taken && taken.id !== id) return NextResponse.json({ error: "That name is taken." }, { status: 409 });
  await db
    .update(pages)
    .set({ handle: parsed.data.handle, status: "published", plan: await paidPlan(session.userId), ownerUserId: session.userId, draftTokenHash: null, updatedAt: new Date() })
    .where(eq(pages.id, id));
  revalidatePath(`/${parsed.data.handle}`);
  return NextResponse.json({ handle: parsed.data.handle, url: `/${parsed.data.handle}` });
}
