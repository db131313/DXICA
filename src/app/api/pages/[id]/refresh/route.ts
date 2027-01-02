import { after, NextResponse } from "next/server";
import { LIMITS } from "@/config/limits";
import { boot } from "@/server/boot";
import { getOwnedPage } from "@/server/dal/pages";
import { refreshPublishedPage } from "@/server/jobs";
import { getOwner } from "@/server/owner";
import { hitLimit } from "@/server/rate-limit";
import { claimSearchRun, prepareSearchRun } from "@/server/run-search";

export const maxDuration = 60;

/** "Check now": the same update the schedule runs, started by the page's owner. */
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { id } = await context.params;
  const page = await getOwnedPage(id, owner);
  if (!page) return NextResponse.json({ error: "Page not found." }, { status: 404 });
  if (page.plan !== "pro") return NextResponse.json({ error: "Updates are part of Pro." }, { status: 402 });
  if (page.status !== "published") return NextResponse.json({ error: "Publish the page first." }, { status: 400 });
  const limit = await hitLimit(`check-now:${id}`, LIMITS.checkNowPerHour, 3600_000);
  if (!limit.ok) return NextResponse.json({ error: "You can check once an hour." }, { status: 429 });
  const run = prepareSearchRun(id);
  await claimSearchRun(id, run.id);
  after(() => refreshPublishedPage(id, { now: true, runId: run.id }));
  return NextResponse.json({ ok: true });
}
