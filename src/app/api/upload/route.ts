import { NextResponse } from "next/server";
import { boot } from "@/server/boot";
import { getOwner } from "@/server/owner";
import { hitLimit } from "@/server/rate-limit";
import { storeBytes } from "@/server/services/storage";
import { uploadBodyExceedsLimit, uploadExceedsLimit } from "@/server/upload-limit";

const ALLOWED = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/gif", "gif"],
  ["font/woff2", "woff2"],
  ["font/woff", "woff"],
  ["font/ttf", "ttf"],
]);

function sniff(buf: Buffer): string | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return "image/png";
  if (buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (buf.length > 6 && buf.toString("ascii", 0, 3) === "GIF") return "image/gif";
  if (buf.length > 4 && buf.toString("ascii", 0, 4) === "wOF2") return "font/woff2";
  if (buf.length > 4 && buf.toString("ascii", 0, 4) === "wOFF") return "font/woff";
  if (buf.length > 4 && buf.readUInt32BE(0) === 0x00010000) return "font/ttf";
  return null;
}

export async function POST(request: Request) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No session." }, { status: 401 });
  const limit = await hitLimit(`upload:${owner.kind === "user" ? owner.userId : owner.tokenHash}`, 20, 3600_000);
  if (!limit.ok) return NextResponse.json({ error: "Upload limit reached. Try again later." }, { status: 429 });
  if (uploadBodyExceedsLimit(request.headers.get("content-length"))) {
    return NextResponse.json({ error: "That file is too large." }, { status: 413 });
  }
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose a file." }, { status: 400 });
  if (uploadExceedsLimit(file.size)) {
    return NextResponse.json({ error: "That file is too large." }, { status: 413 });
  }
  const buf = Buffer.from(await file.arrayBuffer());
  if (uploadExceedsLimit(buf.length)) {
    return NextResponse.json({ error: "That file is too large." }, { status: 413 });
  }
  if (buf.toString("utf8", 0, 100).includes("<svg")) {
    return NextResponse.json({ error: "SVG uploads are not allowed." }, { status: 400 });
  }
  const type = sniff(buf);
  if (!type || !ALLOWED.has(type)) {
    return NextResponse.json({ error: "Use a JPEG, PNG, WebP, GIF or font file." }, { status: 400 });
  }
  const url = await storeBytes(buf, type, ALLOWED.get(type)!);
  return NextResponse.json({ url });
}
