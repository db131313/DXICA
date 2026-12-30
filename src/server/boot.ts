import { mkdirSync } from "node:fs";
import path from "node:path";
import { getDb } from "./db";
import { seedDemo } from "./db/seed";
import { dataDir, featureFlags } from "./env";

let booted: Promise<void> | null = null;

export async function boot() {
  if (!booted) {
    booted = (async () => {
      mkdirSync(path.resolve(process.cwd(), dataDir()), { recursive: true });
      mkdirSync(path.resolve(process.cwd(), dataDir(), "uploads"), { recursive: true });
      featureFlags();
      await getDb();
      await seedDemo();
    })().catch((error) => {
      booted = null;
      throw error;
    });
  }
  await booted;
}
