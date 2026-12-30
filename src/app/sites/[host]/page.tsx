import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageRenderer } from "@/components/page/PageRenderer";
import { boot } from "@/server/boot";
import { getPublishedByDomain, getPublishedByHandle, liveDomainForPage } from "@/server/dal/pages";
import { redirect } from "next/navigation";
import { appUrl, pagesDomain } from "@/server/env";
import { designOf, visibleItems } from "@/lib/page-view";
import { sanitizeCustomCss } from "@/styles/sanitize";
import { jsonForScript } from "@/lib/json-ld";

export const revalidate = 3600;

export async function generateStaticParams() {
  return [];
}

async function load(host: string) {
  await boot();
  const pages = pagesDomain().split(":")[0] ?? "localhost";
  const bare = host.split(":")[0] ?? host;
  if (bare.endsWith(`.${pages}`) || bare.endsWith(".localhost")) {
    const handle = bare.split(".")[0] ?? "";
    return getPublishedByHandle(handle);
  }
  return (await getPublishedByDomain(bare)) ?? (await getPublishedByDomain(host));
}

export async function generateMetadata({ params }: { params: Promise<{ host: string }> }): Promise<Metadata> {
  const { host } = await params;
  const data = await load(host);
  if (!data) return { title: "Not found" };
  const profile = data.page.profile as { name?: string; bio?: string };
  return {
    title: profile.name ?? data.page.handle ?? "DXICA",
    description: profile.bio ?? data.page.keywords,
    robots: data.page.hideFromSearch ? { index: false, follow: false } : undefined,
    alternates: { canonical: `https://${host}` },
    openGraph: {
      title: profile.name ?? data.page.keywords,
      description: profile.bio ?? "",
    },
  };
}

export default async function SitePage({ params }: { params: Promise<{ host: string }> }) {
  const { host } = await params;
  const data = await load(host);
  if (!data) notFound();
  const snapshot = (data.version?.snapshot ?? {}) as { design?: unknown; layout?: string; themeId?: string; customCss?: string; hideBadge?: boolean };
  const design = designOf({
    design: snapshot.design ?? data.page.design,
    themeId: snapshot.themeId ?? data.page.themeId,
    layout: snapshot.layout ?? data.page.layout,
  });
  const bare = host.split(":")[0] ?? host;
  const liveDomain = await liveDomainForPage(data.page.id);
  if (liveDomain && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(liveDomain) && data.page.handle && bare.startsWith(`${data.page.handle}.`)) {
    redirect(`http://${liveDomain}`);
  }
  const items = visibleItems(data.items, true);
  const profile = data.page.profile as { name?: string; bio?: string; avatarUrl?: string };
  const jsonLd =
    data.page.kind === "personal"
      ? {
          "@context": "https://schema.org",
          "@type": "ProfilePage",
          name: profile.name,
          description: profile.bio,
        }
      : null;

  return (
    <>
      {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonForScript(jsonLd) }} /> : null}
      <PageRenderer
        design={design}
        profile={profile}
        items={items}
        blocks={data.blocks}
        kind={data.page.kind}
        plan={data.page.plan}
        hideBadge={Boolean(snapshot.hideBadge ?? data.page.hideBadge)}
        customCss={sanitizeCustomCss(String(snapshot.customCss ?? data.page.customCss ?? ""))}
        mode="live"
        appHref={appUrl()}
      />
    </>
  );
}
