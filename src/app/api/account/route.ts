import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { boot } from "@/server/boot";
import { requireDb } from "@/server/db/holder";
import { pages, user } from "@/server/db/schema";
import { getSessionUser } from "@/server/owner";
import { removeDomain } from "@/server/services/domains";

export async function DELETE() {
  await boot();
  const session = await getSessionUser();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const db = requireDb();
  const owned = await db.select().from(pages).where(eq(pages.ownerUserId, session.userId));
  for (const page of owned) {
    await removeDomain(page.id);
  }
  await db.delete(user).where(eq(user.id, session.userId));
  return NextResponse.json({ ok: true });
}
