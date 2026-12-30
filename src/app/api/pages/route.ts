import { NextResponse } from "next/server";
import { z } from "zod";
import { LIMITS } from "@/config/limits";
import { boot } from "@/server/boot";
import { createDraftPage } from "@/server/dal/pages";
import { ensureDraftToken, getOwner, getSessionUser } from "@/server/owner";
import { sha256 } from "@/server/ids";
import { hitLimit } from "@/server/rate-limit";
import { allowLocalServices } from "@/server/env";
import { runPageSearch } from "@/server/pipeline";

const bodySchema = z.object({ keywords: z.string().trim().min(1).max(120) });

export async function POST(request: Request) {
  await boot();
  const parsed = bodySchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Type a name, brand or topic." }, { status: 400 });
  }
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const user = await getSessionUser();
  const token = user ? null : await ensureDraftToken();
  const owner = user
    ? { kind: "user" as const, userId: user.userId, email: user.email }
    : { kind: "draft" as const, token: token!, tokenHash: sha256(token!) };
  const searchCap = allowLocalServices() ? LIMITS.searchesPerHourLocal : LIMITS.searchesPerHour;
  const ipLimit = await hitLimit(`search-ip:${ip}`, searchCap, 3600_000);
  const cookieLimit = await hitLimit(`search-owner:${user?.userId ?? token}`, searchCap, 3600_000);
  if (!ipLimit.ok || !cookieLimit.ok) {
    return NextResponse.json({ error: "Search limit reached. Try again in an hour. Your page is still editable." }, { status: 429 });
  }
  const created = await createDraftPage({ keywords: parsed.data.keywords, owner });
  void runPageSearch(created.pageId);
  return NextResponse.json({ pageId: created.pageId });
}

export async function GET() {
  await boot();
  const owner = await getOwner();
  return NextResponse.json({ owner: owner?.kind ?? null });
}
