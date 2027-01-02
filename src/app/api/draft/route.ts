import { NextResponse } from "next/server";
import { boot } from "@/server/boot";
import { getPageBundle, latestDraftFor, latestOwnedPage, newCardsFor } from "@/server/dal/pages";
import { getOwner } from "@/server/owner";

export async function GET() {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ draft: null });
  const page = (await latestDraftFor(owner)) ?? (owner.kind === "user" ? await latestOwnedPage(owner) : null);
  const news = await newCardsFor(owner);
  if (!page) return NextResponse.json({ draft: null, news });
  const bundle = await getPageBundle(page.id, owner);
  return NextResponse.json({ draft: bundle, news });
}
