import { and, eq, inArray, like, sql } from "drizzle-orm";
import { youtubeVideos } from "@/search/youtube";
import { requireDb } from "./db/holder";
import { items } from "./db/schema";
import { env } from "./env";

const DAY = 86400_000;
const RENEW_AFTER = 25 * DAY;
const KEEP_AT_MOST = 29 * DAY;

/** YouTube lets us keep details for 30 days. This renews them in time, also on pages that do not update themselves. What the owner typed is never touched. */
export async function renewYoutubeCards(now = Date.now()) {
  const db = requireDb();
  const readAt = sql<string>`${items.raw}->>'readAt'`;
  const before = (age: number) => new Date(now - age).toISOString();
  const mine = eq(items.sourceType, "youtube");
  const due = await db.selectDistinct({ id: items.externalId }).from(items).where(and(mine, sql`${readAt} < ${before(RENEW_AFTER)}`)).limit(500);
  const key = env().YOUTUBE_API_KEY;
  for (let at = 0; key && at < due.length; at += 50) {
    const ids = due.slice(at, at + 50).map((row) => row.id);
    try {
      const found = await youtubeVideos(ids, key, AbortSignal.timeout(15_000));
      const gone = ids.filter((id) => !found.has(id));
      if (gone.length) await db.delete(items).where(and(mine, inArray(items.externalId, gone)));
      for (const [id, video] of found) await db.update(items).set({ title: video.title, author: video.by, raw: { readAt: new Date(now).toISOString() } }).where(and(mine, eq(items.externalId, id)));
    } catch (error) {
      console.error("DXICA: YouTube details not renewed", error instanceof Error ? error.message : error);
      break;
    }
  }
  // Not renewed in time: keep the card as a plain link, without YouTube's details.
  await db.update(items).set({ title: "YouTube video", author: "", publishedAt: null, text: null, raw: null }).where(and(mine, like(items.url, "https://www.youtube.com/%"), sql`${readAt} < ${before(KEEP_AT_MOST)}`));
}
