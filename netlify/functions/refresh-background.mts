import type { Config } from "@netlify/functions";
import { readJobSecret } from "../lib/job-secret.mjs";

export default async (req: Request) => {
  const secret = await readJobSecret();
  if (!secret || req.headers.get("x-dxica-job") !== secret) return new Response("Unauthorized", { status: 401 });
  const body = (await req.json()) as { pageId?: string };
  const origin = process.env.URL ?? process.env.APP_URL ?? "http://localhost:3000";
  await fetch(`${origin}/api/jobs`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-dxica-job": secret },
    body: JSON.stringify({ pageId: body.pageId }),
  });
};

export const config: Config = {
  background: true,
};
