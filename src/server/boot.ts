import { getDb } from "./db";
import { seedDemo } from "./db/seed";
import { featureFlags, setJobSecret, setSigningSecret } from "./env";
import { ensureSigningSecret, readSetting, writeSetting } from "./settings";
import { randomBytes } from "node:crypto";

let booted: Promise<void> | null = null;

export async function boot() {
  if (!booted) {
    booted = (async () => {
      featureFlags();
      await getDb();
      setSigningSecret(await ensureSigningSecret());
      const existing = await readSetting("job-secret");
      if (!existing) await writeSetting("job-secret", randomBytes(24).toString("hex"));
      setJobSecret((await readSetting("job-secret")) ?? "");
      await seedDemo();
      const { startLocalScheduler } = await import("./jobs");
      startLocalScheduler();
    })().catch((error) => {
      booted = null;
      throw error;
    });
  }
  await booted;
}
