import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import Stripe from "stripe";
import { describe, expect, it } from "vitest";

process.env.DXICA_DATA_DIR = mkdtempSync(path.join(tmpdir(), "dxica-bill-"));
process.env.STRIPE_SECRET_KEY = "sk_test_dxica";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_dxica_test";

describe("stripe webhook", () => {
  it("rejects a missing signature", async () => {
    const { handleStripeWebhook } = await import("./billing");
    await expect(handleStripeWebhook("{}", null)).rejects.toThrow();
  });

  it("ignores a repeated event id", async () => {
    const { boot } = await import("../boot");
    await boot();
    const { handleStripeWebhook } = await import("./billing");
    const payload = JSON.stringify({
      id: "evt_repeat_1",
      object: "event",
      type: "ping",
      data: { object: {} },
    });
    const stripe = new Stripe("sk_test_dxica");
    const signature = stripe.webhooks.generateTestHeaderString({
      payload,
      secret: "whsec_dxica_test",
    });
    const first = await handleStripeWebhook(payload, signature);
    const second = await handleStripeWebhook(payload, signature);
    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
  });
});
