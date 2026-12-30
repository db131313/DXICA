import { NextResponse } from "next/server";
import { z } from "zod";
import { boot } from "@/server/boot";
import { requireDb } from "@/server/db/holder";
import { reports } from "@/server/db/schema";
import { newId } from "@/server/ids";
import { hitLimit } from "@/server/rate-limit";
import { sendEmail } from "@/server/services/email";
import { env } from "@/server/env";

const schema = z.object({
  pageUrl: z.string().url().refine((value) => /^https?:\/\//i.test(value), "Use an http or https page URL."),
  reason: z.string().trim().min(4).max(1000),
  email: z.string().email().optional(),
});

export async function POST(request: Request) {
  await boot();
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const limit = await hitLimit(`report:${ip}`, 10, 3600_000);
  if (!limit.ok) return NextResponse.json({ error: "Too many reports. Try again later." }, { status: 429 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Add the page URL and a short reason." }, { status: 400 });
  const db = requireDb();
  await db.insert(reports).values({
    id: newId("rep"),
    pageUrl: parsed.data.pageUrl,
    reason: parsed.data.reason,
    email: parsed.data.email,
    createdAt: new Date(),
  });
  if (env().ADMIN_EMAIL) {
    await sendEmail(env().ADMIN_EMAIL!, "DXICA report", `${parsed.data.pageUrl}\n${parsed.data.reason}`);
  }
  return NextResponse.json({ ok: true });
}
