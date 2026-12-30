import { boot } from "@/server/boot";
import { getAuth } from "@/server/auth";

async function handler(request: Request) {
  await boot();
  return getAuth().handler(request);
}

export const GET = handler;
export const POST = handler;
