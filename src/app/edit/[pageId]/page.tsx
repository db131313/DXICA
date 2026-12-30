import { notFound } from "next/navigation";
import { boot } from "@/server/boot";
import { getPageBundle } from "@/server/dal/pages";
import { getOwner } from "@/server/owner";
import { DxicaApp } from "@/ui/DxicaApp";
import type { Bundle } from "@/ui/cards";

export const dynamic = "force-dynamic";

export default async function EditPage({ params }: { params: Promise<{ pageId: string }> }) {
  await boot();
  const owner = await getOwner();
  if (!owner) notFound();
  const { pageId } = await params;
  const bundle = await getPageBundle(pageId, owner);
  if (!bundle) notFound();
  return <DxicaApp initial={JSON.parse(JSON.stringify(bundle)) as Bundle} />;
}
