import { notFound } from "next/navigation";
import { boot } from "@/server/boot";
import { getPublishedByDomain } from "@/server/dal/pages";
import { appUrl } from "@/server/env";
import { DxicaApp } from "@/ui/DxicaApp";
import { cardsFromBundle, type Bundle } from "@/ui/cards";

export const dynamic = "force-dynamic";

export default async function DomainPage({ params }: { params: Promise<{ host: string }> }) {
  await boot();
  const { host } = await params;
  const published = await getPublishedByDomain(host);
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
              <img src={card.img} alt={card.title} />
            ) : (
              <span>{card.title}</span>
            )}
          </a>
        ))}
      </div>
      <DxicaApp published={{ ...bundle, appUrl: appUrl(), showBadge: false, report: true }} />
    </>
  );
}
