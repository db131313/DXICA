import type { Db } from "./index";

const globalForDb = globalThis as unknown as { dxicaDb?: Db };

export function setDb(db: Db) {
  globalForDb.dxicaDb = db;
}

export function requireDb(): Db {
  if (!globalForDb.dxicaDb) {
    throw new Error("Database is not ready. Call boot() first.");
  }
  return globalForDb.dxicaDb;
}
