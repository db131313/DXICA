import { headers } from "next/headers";
import { boot } from "@/server/boot";
import { getPublishedByHandle } from "@/server/dal/pages";

export const dynamic = "force-dynamic";

export default async function sitemap() {
  await boot();
  const host = (await headers()).get("x-dxica-host") ?? (await headers()).get("host") ?? "";
  const handle = host.split(".")[0] ?? "";
  const data = await getPublishedByHandle(handle);
  if (!data) return [];
  return [{ url: `https://${host.split(":")[0]}`, lastModified: data.page.updatedAt }];
}
