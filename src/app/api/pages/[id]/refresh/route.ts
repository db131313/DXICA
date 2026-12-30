import { NextResponse } from "next/server";
import { LIMITS } from "@/config/limits";
import { boot } from "@/server/boot";
import { getOwnedPage } from "@/server/dal/pages";
import { getOwner } from "@/server/owner";
import { runPageSearch } from "@/server/pipeline";
import { hitLimit } from "@/server/rate-limit";

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No draft." }, { status: 401 });
  const { id } = await context.params;
  const page = await getOwnedPage(id, owner);
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  const max = page.plan === "pro" ? LIMITS.refresh.pro.manualPerDay : LIMITS.refresh.free.manualPerDay;
  const limit = await hitLimit(`refresh:${id}`, max, 86400000);
  if (!limit.ok) return NextResponse.json({ error: "Manual refresh limit reached for today." }, { status: 429 });
  await runPageSearch(id);
  return NextResponse.json({ ok: true });
}
