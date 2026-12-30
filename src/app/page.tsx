import { DxicaApp } from "@/ui/DxicaApp";
import { boot } from "@/server/boot";

export const dynamic = "force-dynamic";

export default async function StartPage() {
  await boot();
  return <DxicaApp />;
}
