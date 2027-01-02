"use client";

import { useState } from "react";
import type { EditorCard } from "./cards";
import { BIN_ICON, Icon } from "./CardTools";

/** Everything the last updates found. All cards are kept unless they are tapped. */
export function NewCards({ cards, asking, onDone }: { cards: EditorCard[]; asking: boolean; onDone: (trash: Set<string>) => void }) {
  const [trash, setTrash] = useState<Set<string>>(new Set());
  const gone = cards.filter((card) => trash.has(card.id)).length;
  const keep = cards.length - gone;
  const flip = (id: string) =>
    setTrash((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <>
      <h2>{cards.length} new {cards.length === 1 ? "card" : "cards"}</h2>
      <p>{asking ? "Visitors can't see these yet." : "These are on your page."} Tap the ones you don&apos;t want.</p>
      <div className="picks">
        {cards.map((card) => <Pick key={card.id} card={card} off={trash.has(card.id)} label={`Delete ${card.title}`} onClick={() => flip(card.id)} />)}
      </div>
      <button className="cta" type="button" onClick={() => onDone(trash)}>{gone ? (keep ? `Keep ${keep}, delete ${gone}` : `Delete ${gone === 1 ? "it" : `all ${gone}`}`) : cards.length === 1 ? "Keep it" : `Keep all ${keep}`}</button>
    </>
  );
}

export function Trash({ cards, onRestore }: { cards: EditorCard[]; onRestore: (id: string) => void }) {
  return (
    <>
      <h2>Deleted cards</h2>
      <p>{cards.length ? "Tap a card to put it back. Updates never bring these back by themselves." : "Nothing here."}</p>
      <div className="picks">
        {cards.map((card) => <Pick key={card.id} card={card} label={`Restore ${card.title}`} onClick={() => onRestore(card.id)} />)}
      </div>
    </>
  );
}

function Pick({ card, off, label, onClick }: { card: EditorCard; off?: boolean; label: string; onClick: () => void }) {
  const title = typeof card.edit.title === "string" ? card.edit.title : card.title;
  const img = typeof card.edit.img === "string" ? card.edit.img : card.img;
  return (
    <button type="button" aria-label={label} aria-pressed={off} title={title} onClick={onClick}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {img ? <img alt="" src={img} srcSet={card.edit.img ? undefined : card.srcset} sizes="120px" loading="lazy" referrerPolicy="no-referrer" /> : <span>{title}</span>}
      {off && <i><Icon d={BIN_ICON} /></i>}
    </button>
  );
}
