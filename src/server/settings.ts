import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { requireDb } from "./db/holder";
import { appSettings } from "./db/schema";

export async function readSetting(key: string): Promise<string | null> {
  const [row] = await requireDb().select().from(appSettings).where(eq(appSettings.key, key));
  return row?.value ?? null;
}

export async function writeSetting(key: string, value: string): Promise<void> {
  const db = requireDb();
  const existing = await readSetting(key);
  if (existing === null) {
    try {
      await db.insert(appSettings).values({ key, value });
      return;
    } catch {
      // Another isolate wrote the same key first.
    }
  }
  const current = await readSetting(key);
  if (current === null) {
    await db.insert(appSettings).values({ key, value });
  }
}

export async function ensureSigningSecret(): Promise<string> {
  const existing = await readSetting("signing-secret");
  if (existing && existing.length >= 32) return existing;
  await writeSetting("signing-secret", randomBytes(32).toString("hex"));
  const stored = await readSetting("signing-secret");
  if (!stored || stored.length < 32) throw new Error("Signing secret could not be stored.");
  return stored;
}
