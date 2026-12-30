import { getDatabase } from "@netlify/database";

/** Same order as jobSecret() in the app: JOB_SECRET if set, otherwise the one the app stored in its database. */
export async function readJobSecret(): Promise<string> {
  const fromEnv = process.env.JOB_SECRET?.trim();
  if (fromEnv) return fromEnv;
  const { sql } = getDatabase();
  const rows = (await sql`select "value" from app_settings where "key" = 'job-secret'`) as { value: string }[];
  return rows[0]?.value ?? "";
}
