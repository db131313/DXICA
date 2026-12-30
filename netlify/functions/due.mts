import type { Config } from "@netlify/functions";
import { readJobSecret } from "../lib/job-secret.mjs";

export default async () => {
  const origin = process.env.URL ?? process.env.APP_URL ?? "http://localhost:3000";
  const secret = await readJobSecret();
  if (!secret) return;
  const listed = await fetch(`${origin}/api/jobs`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-dxica-job": secret },
    body: JSON.stringify({ list: true }),
  });
  const body = (await listed.json().catch(() => ({ ids: [] }))) as { ids?: string[] };
  for (const pageId of body.ids ?? []) {
    await fetch(`${origin}/.netlify/functions/refresh-background`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-dxica-job": secret },
      body: JSON.stringify({ pageId }),
    }).catch(() => undefined);
  }
  await fetch(`${origin}/api/jobs`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-dxica-job": secret },
    body: JSON.stringify({ housekeeping: true }),
  }).catch(() => undefined);
};

export const config: Config = {
  schedule: "*/15 * * * *",
};
