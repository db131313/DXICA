import { DxicaApp } from "@/ui/DxicaApp";
import { boot } from "@/server/boot";
import { shortCommitId } from "@/server/commit";

export const dynamic = "force-dynamic";

export default async function StartPage() {
  await boot();
  return <DxicaApp previewCommit={shortCommitId()} />;
}
