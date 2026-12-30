import { mkdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { dataDir, env } from "../env";
import { setDb } from "./holder";
import { MIGRATION_SQL } from "./migrate";
import * as schema from "./schema";

type Db = PgliteDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  dxicaDb?: Db;
  dxicaReady?: Promise<Db>;
};

async function openPglite(): Promise<Db> {
  const root = path.resolve(process.cwd(), dataDir());
  mkdirSync(root, { recursive: true });
  const dir = path.join(root, "pg");
  const client = new PGlite(dir);
  await client.waitReady;
  await client.exec(MIGRATION_SQL);
  return drizzlePglite({ client, schema });
}

async function openPostgres(url: string): Promise<Db> {
  const client = postgres(url, { max: 5 });
  const db = drizzlePostgres({ client, schema }) as unknown as Db;
  await client.unsafe(MIGRATION_SQL);
  return db;
}

export async function getDb(): Promise<Db> {
  if (globalForDb.dxicaDb) return globalForDb.dxicaDb;
  if (!globalForDb.dxicaReady) {
    globalForDb.dxicaReady = (async () => {
      try {
        const url = env().DATABASE_URL;
        const db = url ? await openPostgres(url) : await openPglite();
        globalForDb.dxicaDb = db;
        setDb(db);
        return db;
      } catch (error) {
        globalForDb.dxicaReady = undefined;
        throw error;
      }
    })();
  }
  return globalForDb.dxicaReady;
}

export async function resetDbForTests(): Promise<void> {
  globalForDb.dxicaDb = undefined;
  globalForDb.dxicaReady = undefined;
}

export { schema };
export type { Db };
