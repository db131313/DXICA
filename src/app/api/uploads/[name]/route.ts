import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { dataDir } from "@/server/env";

export async function GET(_request: Request, context: { params: Promise<{ name: string }> }) {
  const { name } = await context.params;
  if (!/^[a-z0-9_.-]+$/i.test(name)) return new NextResponse("Not found", { status: 404 });
  try {
    const file = await readFile(path.resolve(process.cwd(), dataDir(), "uploads", name));
    const type = name.endsWith(".webp") ? "image/webp" : name.endsWith(".png") ? "image/png" : "image/jpeg";
    return new NextResponse(file, { headers: { "Content-Type": type, "Cache-Control": "public, max-age=31536000" } });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
