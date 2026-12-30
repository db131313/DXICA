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

  it("keeps Pro during the grace period and returns the page afterward", async () => {
    const { requireDb } = await import("../db/holder");
    const { pages, subscriptions, user } = await import("../db/schema");
    const { eq } = await import("drizzle-orm");
    const { downgradeLocal, expireGracePeriods, setLocalPlan } = await import("./billing");
    const db = requireDb();
    const now = new Date();
    await db.insert(user).values({
      id: "grace-user",
      name: "Grace",
      email: "grace@example.com",
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(pages).values({
      id: "grace-page",
      ownerUserId: "grace-user",
      handle: "gracepage",
      keywords: "Grace",
      plan: "free",
      status: "published",
      createdAt: now,
      updatedAt: now,
    });
    await setLocalPlan("grace-user", "pro");
    await downgradeLocal("grace-user");
    const [during] = await db.select().from(pages).where(eq(pages.id, "grace-page"));
    const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, "grace-user"));
    expect(during?.plan).toBe("pro");
    expect(sub?.graceEndsAt && sub.graceEndsAt.getTime() > Date.now()).toBe(true);
    await db.update(subscriptions).set({ graceEndsAt: new Date(Date.now() - 1000) }).where(eq(subscriptions.userId, "grace-user"));
    await expireGracePeriods();
    const [after] = await db.select().from(pages).where(eq(pages.id, "grace-page"));
    expect(after?.plan).toBe("free");
  });
});
