import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { boot } from "@/server/boot";
import { requireDb } from "@/server/db/holder";
import { domains, pages } from "@/server/db/schema";
import { getSessionUser } from "@/server/owner";
import { addDomain, checkDomain, removeDomain } from "@/server/services/domains";

const schema = z.object({
  action: z.enum(["add", "check", "remove"]),
  domain: z.string().optional(),
});

export async function POST(request: Request) {
  await boot();
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in to manage a domain." }, { status: 401 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Unknown domain action." }, { status: 400 });
  const db = requireDb();
  const [page] = await db.select().from(pages).where(eq(pages.ownerUserId, user.userId));
  if (!page) return NextResponse.json({ error: "Publish a page first." }, { status: 400 });
  if (page.plan !== "pro") return NextResponse.json({ error: "Custom domains are part of Pro.", pro: true }, { status: 402 });
  try {
    if (parsed.data.action === "add") {
      if (!parsed.data.domain) return NextResponse.json({ error: "Enter a domain." }, { status: 400 });
      return NextResponse.json(await addDomain(page.id, parsed.data.domain));
    }
    const [row] = await db.select().from(domains).where(eq(domains.pageId, page.id));
    if (parsed.data.action === "remove") {
      await removeDomain(page.id);
      return NextResponse.json({ ok: true });
    }
    if (!row) return NextResponse.json({ error: "No domain yet." }, { status: 400 });
    const status = await checkDomain(row.id);
    const [updated] = await db.select().from(domains).where(eq(domains.id, row.id));
    return NextResponse.json({ status, records: updated?.dnsRecords ?? [] });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Domain update failed." }, { status: 400 });
  }
}

export async function GET() {
  await boot();
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in." }, { status: 401 });
  const db = requireDb();
  const [page] = await db.select().from(pages).where(eq(pages.ownerUserId, user.userId));
  if (!page) return NextResponse.json({ domain: null, plan: "free", handle: null });
  const [row] = await db.select().from(domains).where(eq(domains.pageId, page.id));
  const { subscriptions } = await import("@/server/db/schema");
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, user.userId));
  return NextResponse.json({
    graceEndsAt: sub?.graceEndsAt ?? null,
    domain: row ?? null,
    plan: page.plan,
    handle: page.handle,
    pageId: page.id,
    approveNewItems: page.approveNewItems,
    hideFromSearch: page.hideFromSearch,
    hideBadge: page.hideBadge,
  });
}
