"use client";

import { useEffect, useRef } from "react";
import { embedOf } from "@/config/networks";
import type { EditorCard } from "./cards";
import { Favicon } from "./Favicon";
import { Icon } from "./CardTools";

export type PreviewCard = Pick<EditorCard, "srcset" | "placeholder" | "width" | "height"> & { id: string; title: string; text: string; by: string; url: string; img: string; host: string };

/** A closer look before leaving the page: the whole picture, where it is from, and one button that opens the source. */
export function CardPreview({ card, at, total, onStep }: { card: PreviewCard; at: number; total: number; onStep: (by: number) => void }) {
  const step = useRef(onStep);
  useEffect(() => {
    step.current = onStep;
  });
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") step.current(1);
      else if (event.key === "ArrowLeft") step.current(-1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const by = card.by && card.by !== card.host && card.by !== card.text ? card.by : "";
  const link = { href: card.url, target: "_blank", rel: "noopener noreferrer" } as const;
  const embed = embedOf(card.url);
  return (
    <div className="look" key={card.id}>
      {embed ? (
        <div className="look-pic embed">
          <iframe src={embed.src} title={`${embed.network}: ${card.title}`} loading="lazy" allow="encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        </div>
      ) : (
        <a className={`look-pic${card.img ? "" : " none"}`} {...link} tabIndex={-1} aria-hidden="true">
          {card.img ? (
            <>
              <span style={{ backgroundImage: `url("${card.placeholder || card.img}")` }} />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="" src={card.img} srcSet={card.srcset} sizes="(max-width: 760px) 100vw, 620px" referrerPolicy="no-referrer" />
            </>
          ) : (
            <b>{card.title}</b>
          )}
        </a>
      )}
      <div className="look-text">
        <p className="look-site"><Favicon host={card.host} className="look-fav" />{card.host}</p>
        <h2>{card.title}</h2>
        {by && <p>{by}</p>}
        {card.text && card.text !== card.title && <p className="look-more">{card.text}</p>}
        <div className="look-end">
          <a className="cta" {...link}>Open {card.host || "link"} ↗</a>
          {total > 1 && (
            <div className="look-step">
              <button type="button" aria-label="Previous card" onClick={() => onStep(-1)}><Icon d="M15 5l-7 7 7 7" /></button>
              <span>{at + 1} of {total}</span>
              <button type="button" aria-label="Next card" onClick={() => onStep(1)}><Icon d="M9 5l7 7-7 7" /></button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
