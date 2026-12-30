import { NextResponse } from "next/server";
import { z } from "zod";
import { boot } from "@/server/boot";
import { listVersions, restoreVersion } from "@/server/dal/pages";
import { getOwner } from "@/server/owner";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No draft." }, { status: 401 });
  const { id } = await context.params;
  const versions = await listVersions(id, owner);
  return NextResponse.json({
    versions: versions.map((version) => ({ id: version.id, createdAt: version.createdAt })),
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) return NextResponse.json({ error: "No draft." }, { status: 401 });
  const { id } = await context.params;
  const parsed = z.object({ versionId: z.string() }).safeParse(await request.json());
  if (!parsed.success) return NextResponse.json({ error: "Choose a version." }, { status: 400 });
  const restored = await restoreVersion(id, parsed.data.versionId, owner);
  if (!restored) return NextResponse.json({ error: "Version not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
