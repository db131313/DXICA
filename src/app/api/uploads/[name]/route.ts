import { NextResponse } from "next/server";
import { boot } from "@/server/boot";
import { readStoredUpload } from "@/server/services/storage";

export async function GET(_request: Request, context: { params: Promise<{ name: string }> }) {
  const { name } = await context.params;
  if (!/^[a-z0-9_.-]+$/i.test(name)) return new NextResponse("Not found", { status: 404 });
  await boot();
  const file = await readStoredUpload(name);
  if (!file) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(file.bytes), {
    headers: { "Content-Type": file.contentType, "Cache-Control": "public, max-age=31536000" },
  });
}
