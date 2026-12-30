import { getDb } from "./db";
import { seedDemo } from "./db/seed";
import { featureFlags, setSigningSecret } from "./env";
import { ensureSigningSecret } from "./settings";

let booted: Promise<void> | null = null;

export async function boot() {
  if (!booted) {
    booted = (async () => {
      featureFlags();
      await getDb();
      setSigningSecret(await ensureSigningSecret());
      await seedDemo();
    })().catch((error) => {
      booted = null;
      throw error;
    });
  }
  await booted;
}
