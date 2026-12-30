import { NextResponse } from "next/server";
import { boot } from "@/server/boot";
import { handleStripeWebhook } from "@/server/services/billing";

export async function POST(request: Request) {
  await boot();
  const raw = await request.text();
  try {
    const result = await handleStripeWebhook(raw, request.headers.get("stripe-signature"));
    return NextResponse.json({ received: true, duplicate: result.duplicate });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid webhook." }, { status: 400 });
  }
}
