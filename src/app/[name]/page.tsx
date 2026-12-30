import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isValidHandle } from "@/config/reserved";
import { boot } from "@/server/boot";
import { getPublishedByHandle } from "@/server/dal/pages";
import { appUrl } from "@/server/env";
import { DxicaApp } from "@/ui/DxicaApp";
import { cardsFromBundle, type Bundle } from "@/ui/cards";

export const revalidate = 60;

async function load(name: string) {
  await boot();
  if (!isValidHandle(name)) return null;
  return getPublishedByHandle(name);
}

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }): Promise<Metadata> {
  const { name } = await params;
  const published = await load(name);
  if (!published) return { title: "DXICA" };
  const title = published.page.pageTitle || published.page.query || name;
  const image = published.items.find((item) => item.imageUrl)?.imageUrl;
  return {
    title,
    description: `${title} on DXICA`,
    openGraph: { title, images: image ? [image] : [] },
  };
}

export default async function PublishedPage({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const published = await load(name);
  if (!published) notFound();
  const bundle = published as unknown as Bundle;
  const cards = cardsFromBundle(bundle).filter((card) => !card.hidden);
  return (
    <>
      <div className="plain-grid">
        {cards.map((card) => (
          <a key={card.id} href={card.url} target="_blank" rel="noopener noreferrer">
            {card.img ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={card.img} srcSet={card.srcset} sizes="(max-width: 700px) 50vw, 240px" alt={card.title} />
            ) : (
              <span>{card.title}</span>
            )}
          </a>
        ))}
      </div>
      <DxicaApp published={{ ...bundle, appUrl: appUrl(), showBadge: published.page.plan !== "pro", report: true }} />
    </>
  );
}
