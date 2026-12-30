import { NextResponse } from "next/server";
import { boot } from "@/server/boot";
import { assertJobSecret, listDuePages, refreshPublishedPage, runDueJobs, runHousekeeping } from "@/server/jobs";

export async function POST(request: Request) {
  await boot();
  if (!assertJobSecret(request.headers.get("x-dxica-job"))) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as { pageId?: string; list?: boolean; housekeeping?: boolean };
  if (body.list) {
    const due = await listDuePages();
    return NextResponse.json({ ids: due.map((page) => page.id) });
  }
  if (body.housekeeping) {
    await runHousekeeping();
    return NextResponse.json({ ok: true });
  }
  if (body.pageId) {
    const result = await refreshPublishedPage(body.pageId);
    return NextResponse.json(result);
  }
  await runDueJobs();
  return NextResponse.json({ ok: true });
}
