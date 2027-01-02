import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { requireDb } from "../db/holder";
import { pages, stripeEvents, subscriptions } from "../db/schema";
import { allowLocalServices, appUrl, env, featureFlags, isProduction } from "../env";
import { newId } from "../ids";

function stripeClient(): Stripe | null {
  const key = env().STRIPE_SECRET_KEY;
  if (!key) return null;
  return new Stripe(key);
}

/** A page published after its owner upgraded is Pro as well. */
export async function paidPlan(userId: string): Promise<"free" | "pro"> {
  const [sub] = await requireDb().select().from(subscriptions).where(eq(subscriptions.userId, userId));
  if (!sub) return "free";
  const inGrace = Boolean(sub.graceEndsAt && sub.graceEndsAt.getTime() > Date.now());
  return sub.status === "active" || inGrace ? "pro" : "free";
}

export async function startCheckout(userId: string, interval: "month" | "year"): Promise<{ url: string }> {
  const flags = featureFlags();
  if (!env().STRIPE_SECRET_KEY) {
    if (isProduction() || !allowLocalServices() || !flags.localBilling) {
      throw new Error("Billing is not configured.");
    }
    await setLocalPlan(userId, "pro", interval);
    return { url: `${appUrl()}/settings?upgraded=1` };
  }
  const stripe = stripeClient()!;
  const price = interval === "year" ? env().STRIPE_PRICE_YEARLY : env().STRIPE_PRICE_MONTHLY;
  if (!price) throw new Error("Stripe price IDs are missing.");
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price, quantity: 1 }],
    success_url: `${appUrl()}/settings?upgraded=1`,
    cancel_url: `${appUrl()}/settings`,
    client_reference_id: userId,
    metadata: { userId, interval },
  });
  if (!session.url) throw new Error("Stripe did not return a checkout URL.");
  return { url: session.url };
}

export async function openPortal(userId: string): Promise<{ url: string }> {
  if (!env().STRIPE_SECRET_KEY) {
    if (isProduction() || !allowLocalServices()) throw new Error("Billing is not configured.");
    return { url: `${appUrl()}/settings` };
  }
  const db = requireDb();
  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  if (!sub?.stripeCustomerId) throw new Error("No billing account yet.");
  const stripe = stripeClient()!;
  const portal = await stripe.billingPortal.sessions.create({
    customer: sub.stripeCustomerId,
    return_url: `${appUrl()}/settings`,
  });
  return { url: portal.url };
}

export async function setLocalPlan(userId: string, plan: "free" | "pro", interval: "month" | "year" = "month") {
  if (isProduction() || !allowLocalServices()) {
    throw new Error("Local billing cannot run in production.");
  }
  const db = requireDb();
  const now = new Date();
  const [existing] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  if (existing) {
    await db
      .update(subscriptions)
      .set({ status: plan === "pro" ? "active" : "inactive", interval, updatedAt: now, graceEndsAt: null })
      .where(eq(subscriptions.userId, userId));
  } else {
    await db.insert(subscriptions).values({
      id: newId("sub"),
      userId,
      status: plan === "pro" ? "active" : "inactive",
      interval,
      updatedAt: now,
    });
  }
  await db.update(pages).set({ plan, updatedAt: now }).where(eq(pages.ownerUserId, userId));
}

export async function handleStripeWebhook(rawBody: string, signature: string | null): Promise<{ duplicate: boolean }> {
  const secret = env().STRIPE_WEBHOOK_SECRET;
  const stripe = stripeClient();
  if (!stripe || !secret) throw new Error("Stripe webhook is not configured.");
  if (!signature) throw new Error("Missing Stripe signature.");
  const event = stripe.webhooks.constructEvent(rawBody, signature, secret);
  const db = requireDb();
  const [seen] = await db.select().from(stripeEvents).where(eq(stripeEvents.id, event.id));
  if (seen) return { duplicate: true };
  await db.insert(stripeEvents).values({ id: event.id, type: event.type, processedAt: new Date() });

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const userId = session.client_reference_id ?? session.metadata?.userId;
    if (userId) {
      await upsertSubscription(userId, {
        status: "active",
        stripeCustomerId: typeof session.customer === "string" ? session.customer : null,
        stripeSubscriptionId: typeof session.subscription === "string" ? session.subscription : null,
        interval: session.metadata?.interval === "year" ? "year" : "month",
      });
      await db.update(pages).set({ plan: "pro", updatedAt: new Date() }).where(eq(pages.ownerUserId, userId));
    }
  }

  if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
    const sub = event.data.object as Stripe.Subscription;
    const userId = sub.metadata?.userId;
    const dbSub = userId
      ? (await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)))[0]
      : (await db.select().from(subscriptions).where(eq(subscriptions.stripeSubscriptionId, sub.id)))[0];
    if (dbSub) {
      const active = sub.status === "active" || sub.status === "trialing";
      const grace = active ? null : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await db
        .update(subscriptions)
        .set({
          status: active ? "active" : sub.status,
          graceEndsAt: grace,
          stripeSubscriptionId: sub.id,
          updatedAt: new Date(),
        })
        .where(eq(subscriptions.id, dbSub.id));
      if (!active && grace) {
        // Keep Pro until the grace period ends. The scheduler returns the page later.
      }
    }
  }

  if (event.type === "invoice.payment_failed") {
    const invoice = event.data.object as Stripe.Invoice;
    const customerId = typeof invoice.customer === "string" ? invoice.customer : null;
    if (customerId) {
      const [dbSub] = await db.select().from(subscriptions).where(eq(subscriptions.stripeCustomerId, customerId));
      if (dbSub) {
        await db
          .update(subscriptions)
          .set({
            status: "past_due",
            graceEndsAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            updatedAt: new Date(),
          })
          .where(eq(subscriptions.id, dbSub.id));
      }
    }
  }

  return { duplicate: false };
}

async function upsertSubscription(
  userId: string,
  data: {
    status: string;
    stripeCustomerId: string | null;
    stripeSubscriptionId: string | null;
    interval: string;
  },
) {
  const db = requireDb();
  const [existing] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  const now = new Date();
  if (existing) {
    await db.update(subscriptions).set({ ...data, updatedAt: now, graceEndsAt: null }).where(eq(subscriptions.userId, userId));
  } else {
    await db.insert(subscriptions).values({
      id: newId("sub"),
      userId,
      ...data,
      updatedAt: now,
    });
  }
}

export async function downgradeLocal(userId: string) {
  if (isProduction() || !allowLocalServices()) {
    throw new Error("Local billing cannot run in production.");
  }
  const db = requireDb();
  const graceEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const [existing] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
  if (existing) {
    await db
      .update(subscriptions)
      .set({ status: "canceled", graceEndsAt, updatedAt: new Date() })
      .where(eq(subscriptions.userId, userId));
  } else {
    await db.insert(subscriptions).values({
      id: newId("sub"),
      userId,
      status: "canceled",
      interval: "month",
      graceEndsAt,
      updatedAt: new Date(),
    });
  }
}

export async function expireGracePeriods() {
  const db = requireDb();
  const rows = await db.select().from(subscriptions);
  const now = Date.now();
  for (const row of rows) {
    if (!row.graceEndsAt || row.graceEndsAt.getTime() > now) continue;
    await db.update(pages).set({ plan: "free", hideBadge: false, updatedAt: new Date() }).where(eq(pages.ownerUserId, row.userId));
    const owned = await db.select().from(pages).where(eq(pages.ownerUserId, row.userId));
    const { removeDomain } = await import("./domains");
    for (const page of owned) await removeDomain(page.id);
    await db.update(subscriptions).set({ status: "inactive", graceEndsAt: null, updatedAt: new Date() }).where(eq(subscriptions.id, row.id));
  }
}
