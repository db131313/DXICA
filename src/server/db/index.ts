import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "../env";
import { setDb } from "./holder";
import * as schema from "./schema";

type Db = PgliteDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  dxicaDb?: Db;
  dxicaReady?: Promise<Db>;
  dxicaPglite?: PGlite;
};

function publishedApp(): boolean {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}

function building(): boolean {
  return process.env.npm_lifecycle_event === "build" || process.env.NEXT_PHASE === "phase-production-build";
}

function localDbPath(): string | undefined {
  if (building()) return undefined;
  const dataDir = process.env.DXICA_DATA_DIR?.trim();
  if (dataDir) return path.join(dataDir, "pg");
  return ".pglite";
}

async function migrationFiles(): Promise<string[]> {
  return (await readdir("migrations").catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
}

async function applyPgliteMigrations(client: PGlite) {
  await client.exec("create table if not exists schema_migrations (name text primary key)");
  const done = new Set((await client.query<{ name: string }>("select name from schema_migrations")).rows.map((row) => row.name));
  for (const file of (await migrationFiles()).filter((name) => !done.has(name))) {
    const migration = await readFile(path.join("migrations", file), "utf8");
    await client.transaction(async (tx) => {
      await tx.exec(migration);
      await tx.query("insert into schema_migrations (name) values ($1)", [file]);
    });
  }
}

async function applyPostgresMigrations(client: postgres.Sql) {
  await client`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
  const done = new Set((await client<{ name: string }[]>`select name from schema_migrations`).map((row) => row.name));
  for (const file of (await migrationFiles()).filter((name) => !done.has(name))) {
    const migration = await readFile(path.join("migrations", file), "utf8");
    await client.begin(async (tx) => {
      await tx.unsafe(migration);
      await tx`insert into schema_migrations (name) values (${file})`;
    });
  }
}

async function openPglite(): Promise<Db> {
  const client = new PGlite(localDbPath());
  globalForDb.dxicaPglite = client;
  await client.waitReady;
  await applyPgliteMigrations(client);
  return drizzlePglite({ client, schema });
}

async function openPostgres(url: string): Promise<Db> {
  const client = postgres(url, { max: 5 });
  await applyPostgresMigrations(client);
  return drizzlePostgres({ client, schema }) as unknown as Db;
}

export async function getDb(): Promise<Db> {
  if (globalForDb.dxicaDb) return globalForDb.dxicaDb;
  if (!globalForDb.dxicaReady) {
    globalForDb.dxicaReady = (async () => {
      try {
        const url = env().DATABASE_URL;
        if (!url && publishedApp() && !building()) {
          throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
        }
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
  await globalForDb.dxicaPglite?.close().catch(() => undefined);
  globalForDb.dxicaPglite = undefined;
  globalForDb.dxicaDb = undefined;
  globalForDb.dxicaReady = undefined;
}

export { schema };
export type { Db };
