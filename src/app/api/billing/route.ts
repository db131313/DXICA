import { NextResponse } from "next/server";
import { z } from "zod";
import { boot } from "@/server/boot";
import { getSessionUser } from "@/server/owner";
import { downgradeLocal, openPortal, startCheckout } from "@/server/services/billing";
import { featureFlags } from "@/server/env";

const schema = z.object({
  action: z.enum(["checkout", "portal", "downgrade"]).optional(),
  interval: z.enum(["month", "year"]).optional(),
});

export async function POST(request: Request) {
  await boot();
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Sign in to change your plan." }, { status: 401 });
  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Unknown billing action." }, { status: 400 });
  try {
    if (!parsed.data.action || parsed.data.action === "checkout") {
      return NextResponse.json(await startCheckout(user.userId, parsed.data.interval ?? "month"));
    }
    if (parsed.data.action === "portal") return NextResponse.json(await openPortal(user.userId));
    if (!featureFlags().localBilling) return NextResponse.json({ error: "Use the billing portal to change plans." }, { status: 400 });
    await downgradeLocal(user.userId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Billing failed." }, { status: 400 });
  }
}
