"use client";

import { Fragment, useEffect, useLayoutEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { inkOn, posterLines, safeLink, type Hero } from "@/styles/hero";
import { fontStack } from "@/styles/registry";
import { Backdrop } from "./Backdrop";
import type { EditorCard } from "./cards";
import { Favicon } from "./Favicon";

const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;
const cssUrl = (url: string) => (url ? `url("${url}")` : "none");
const linkProps = (href: string) => (href.startsWith("http") ? { href, target: "_blank", rel: "noopener noreferrer" } : href ? { href } : {});
const nameOf = (href: string) => {
  try {
    return href.startsWith("http") ? new URL(href).hostname.replace(/^www\./, "") : href.replace(/^(mailto|tel):/, "");
  } catch {
    return "";
  }
};

/** The section at the top of a page. In the editor, clicking a part of it opens the field that changes it. */
export function PageHero({ hero, is3d, picture, onEdit, onRoom }: {
  hero: Hero;
  is3d: boolean;
  /** The first card with a picture, used where the hero needs one and none was chosen. */
  picture?: EditorCard;
  onEdit?: (field: string) => void;
  /** Called with the height this takes away from the cards, and whether it floats over them. */
  onRoom: (space: number, over: boolean) => void;
}) {
  const box = useRef<HTMLElement>(null);
  const room = useRef(onRoom);
  const over = hero.place === "over";
  useEffect(() => {
    room.current = onRoom;
  });
  useBrowserLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const tell = () => room.current(over ? 0 : el.offsetHeight, over);
    tell();
    const watch = new ResizeObserver(tell);
    watch.observe(el);
    return () => {
      watch.disconnect();
      room.current(0, false);
    };
  }, [over]);

  const firstPicture = typeof picture?.edit.img === "string" ? picture.edit.img : picture?.img ?? "";
  const photo = hero.photo || (hero.style === "split" ? firstPicture : "");
  const title = hero.title.trim();
  const buttons = hero.buttons.map((row, at) => ({ ...row, at, href: safeLink(row.url) })).filter((row) => (onEdit ? row.label || row.url : row.label && row.href));
  const links = hero.links.map((url, at) => ({ at, href: safeLink(url) })).filter((row) => row.href);
  const edit = (field: string) => (onEdit ? { "data-edit": "", onClick: (event: MouseEvent) => { event.preventDefault(); onEdit(field); } } : {});

  const style = {
    "--hx-h": `${hero.height}svh`, "--hx-ts": `${hero.ts}px`, "--hx-tw": hero.tw, "--hx-tc": hero.tc, "--hx-font": fontStack(hero.font), "--hx-case": hero.tcase,
    "--hx-track": `${hero.tracking / 100}em`, "--hx-lead": hero.leading, "--hx-xs": `${hero.xs}px`, "--hx-hue": hero.hue,
    "--hx-photo": `${hero.photoSize}px`, "--hx-r": hero.photoShape === "circle" ? "50%" : hero.photoShape === "soft" ? "24px" : "0", "--hx-bc": hero.bc, "--hx-bi": inkOn(hero.bc), "--hx-br": `${hero.br}px`,
    "--hx-dark": hero.dark / 100, "--hx-blur": `${hero.blur}px`, "--hx-at": `${hero.px}% ${hero.py}%`,
    "--hx-ink": cssUrl(hero.fx === "photo" ? hero.bgImage || photo || firstPicture : ""),
    "--hx-dur": hero.speed > 0 ? `${Math.max(6, (title.length + 4) * 1.1) / hero.speed}s` : "0s",
  } as CSSProperties;

  return (
    <section
      id="pagehero"
      ref={box}
      data-style={hero.style}
      data-place={hero.place}
      data-align={hero.align}
      data-pos={hero.pos}
      data-ink={hero.fx}
      data-enter={hero.enter}
      data-buttons={hero.bs}
      data-3d={is3d ? "" : undefined}
      data-editor={onEdit ? "" : undefined}
      style={style}
      onClick={onEdit ? (event) => { if (event.target === event.currentTarget || (event.target as HTMLElement).className === "hx-in") onEdit(""); } : undefined}
    >
      {over ? <div className="hx-shade" aria-hidden="true" /> : hero.back !== "none" && (
        <div className="hx-back" data-edge={hero.edge} aria-hidden="true">
          {hero.back === "color" && <div className="hx-fill" style={{ background: hero.bg }} />}
          {hero.back === "fx" && <Backdrop fx={hero.bgFx} hue={hero.bgHue} preview />}
          {hero.back === "image" && <div className={`hx-fill hx-img${hero.zoom ? " hx-zoom" : ""}`} style={{ backgroundImage: cssUrl(hero.bgImage || firstPicture) }} />}
          {hero.back === "image" && <div className="hx-fill hx-dark" />}
        </div>
      )}
      <div className="hx-in" key={`${hero.enter}-${hero.style}`}>
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img className="hx-photo" alt="" src={photo} referrerPolicy="no-referrer" draggable={false} {...edit("photo")} />
        )}
        <div className="hx-copy">
          {hero.kicker && <p className="hx-kicker" {...edit("kicker")}>{hero.kicker}</p>}
          {title && <Title hero={hero} title={title} is3d={is3d} {...edit("title")} />}
          {hero.text && <p className="hx-text" {...edit("text")}>{hero.text}</p>}
          {buttons.length > 0 && (
            <div className="hx-buttons">
              {buttons.map((row) => <a key={row.at} {...linkProps(row.href)} {...edit(`button-${row.at}`)}>{row.label || "Button"}</a>)}
            </div>
          )}
          {links.length > 0 && (
            <div className="hx-links">
              {links.map((row) => {
                const name = nameOf(row.href);
                return (
                  <a key={row.at} {...linkProps(row.href)} aria-label={name} title={name} {...edit("links")}>
                    {row.href.startsWith("mailto:") ? "@" : row.href.startsWith("tel:") ? "☏" : name[0]?.toUpperCase()}
                    {row.href.startsWith("http") && <Favicon host={name} className="hx-fav" />}
                  </a>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Title({ hero, title, is3d, ...rest }: { hero: Hero; title: string; is3d: boolean }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const poster = hero.style === "poster";
  const lines = poster ? posterLines(title) : [];
  // Poster lines are each made exactly as wide as the page.
  useBrowserLayoutEffect(() => {
    const el = ref.current;
    if (!poster || !el) return;
    const fit = () => {
      const rows = [...el.children] as HTMLElement[];
      const wide = el.clientWidth;
      const tall = (window.innerHeight * (is3d ? 0.34 : 0.62)) / rows.length;
      for (const row of rows) {
        row.style.fontSize = "100px";
        row.style.fontSize = `${Math.min((wide / Math.max(row.scrollWidth, 1)) * 99, tall)}px`;
      }
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el.parentElement!);
    document.fonts.addEventListener("loadingdone", fit);
    return () => {
      watch.disconnect();
      document.fonts.removeEventListener("loadingdone", fit);
    };
  }, [poster, title, is3d, hero.font, hero.tw, hero.tracking, hero.tcase]);

  let body: ReactNode = title;
  if (poster) body = lines.map((line, at) => <Fragment key={at}>{at > 0 && " "}<span className="hx-line" style={{ "--i": at } as CSSProperties}>{line}</span></Fragment>);
  else if (hero.style === "ticker") {
    // Two equal halves. Moving by one half lands exactly where it started.
    body = <span className="hx-run">{[0, 1].map((half) => <span key={half}>{[0, 1, 2, 3].map((at) => <span key={at} aria-hidden={half + at > 0 || undefined}>{title}<i aria-hidden="true">✦</i></span>)}</span>)}</span>;
  } else if (hero.enter === "words") body = title.split(/\s+/).map((word, at) => <Fragment key={at}>{at > 0 && " "}<span className="hx-word" style={{ "--i": at } as CSSProperties}>{word}</span></Fragment>);
  return <h1 ref={ref} className="hx-title" {...rest}>{body}</h1>;
}
