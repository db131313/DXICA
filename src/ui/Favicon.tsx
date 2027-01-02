"use client";

import { useState } from "react";

/** The icon of the site a card comes from. If there is none, nothing is drawn. */
export function Favicon({ host, className = "fav" }: { host: string; className?: string }) {
  const [broken, setBroken] = useState("");
  if (!host || broken === host) return null;
  return (
    <span className={className} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img alt="" src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=64`} width={16} height={16} loading="lazy" draggable={false} referrerPolicy="no-referrer" onError={() => setBroken(host)} />
    </span>
  );
}
