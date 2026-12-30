import { eq } from "drizzle-orm";
import { requireDb } from "./db/holder";
import { rateLimits } from "./db/schema";

export async function hitLimit(bucket: string, max: number, windowMs: number): Promise<{ ok: boolean; remaining: number }> {
  const db = requireDb();
  const now = Date.now();
  const [row] = await db.select().from(rateLimits).where(eq(rateLimits.id, bucket));
  if (!row || row.resetAt.getTime() < now) {
    await db
      .insert(rateLimits)
      .values({ id: bucket, bucket, count: 1, resetAt: new Date(now + windowMs) })
      .onConflictDoUpdate({ target: rateLimits.id, set: { count: 1, resetAt: new Date(now + windowMs) } });
    return { ok: true, remaining: max - 1 };
  }
  if (row.count >= max) return { ok: false, remaining: 0 };
  await db.update(rateLimits).set({ count: row.count + 1 }).where(eq(rateLimits.id, bucket));
  return { ok: true, remaining: max - row.count - 1 };
}
