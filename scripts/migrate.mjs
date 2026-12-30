import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

// Netlify applies netlify/database/migrations before publish. The build role cannot CREATE in schema public.
// `netlify deploy` builds on this machine, where NETLIFY may be unset but NETLIFY_DB_URL is present.
if (process.env.NETLIFY === "true" || process.env.NETLIFY_DB_URL?.trim()) {
  console.log("migrate: Netlify applies database migrations");
  process.exit(0);
}

const url = process.env.NETLIFY_DB_URL?.trim() || process.env.DATABASE_URL?.trim() || "";
const dirs = ["migrations", "netlify/database/migrations"];
const files = [];
for (const dir of dirs) {
  const names = (await readdir(dir).catch(() => [])).filter((file) => file.endsWith(".sql"));
  for (const name of names) files.push({ dir, name });
}
files.sort((a, b) => a.name.localeCompare(b.name));
if (url === "" || files.length === 0) {
  console.log("migrate: nothing to do");
  process.exit(0);
}

const seen = new Set();
const client = new pg.Client({ connectionString: process.env.DATABASE_URL_UNPOOLED?.trim() || url });
await client.connect();
try {
  await client.query("set lock_timeout = '60s'");
  await client.query("select pg_advisory_lock(7272741)");
  await client.query(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const done = new Set((await client.query("select name from schema_migrations")).rows.map((row) => row.name));
  for (const file of files) {
    if (seen.has(file.name) || done.has(file.name)) continue;
    seen.add(file.name);
    await client.query("begin");
    try {
      await client.query(await readFile(`${file.dir}/${file.name}`, "utf8"));
      await client.query("insert into schema_migrations (name) values ($1)", [file.name]);
      await client.query("commit");
      console.log(`migrate: applied ${file.name}`);
    } catch (error) {
      await client.query("rollback");
      throw error;
    }
  }
} finally {
  await client.end();
}
