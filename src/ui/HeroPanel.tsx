"use client";

import { useEffect, useRef, useState } from "react";
import { HERO_MAX, HERO_PRESETS, HERO_STYLES, safeLink, type Hero } from "@/styles/hero";
import { BASE_FONTS, BGS, BG_FX, MORE_FONTS, fontStack } from "@/styles/registry";
import { Backdrop, FX_NAMES } from "./Backdrop";
import { Range, Seg } from "./controls";

const STYLES: Record<Hero["style"], [string, string]> = {
  center: ["Center", "M7 7h10v3H7zM5 11.5h14v3H5zM9 16.5h6v2H9z"],
  left: ["Left", "M2 7h11v3H2zM2 11.5h15v3H2zM2 16.5h6v2H2z"],
  split: ["Split", "M2 7h9v3H2zM2 11.5h8v3H2zM2 16.5h5v2H2zM13 3h9v18h-9z"],
  corner: ["Corner", "M2 12h8v3H2zM2 16h13v5H2z"],
  poster: ["Poster", "M1 4h22v7H1zM1 13h22v8H1z"],
  ticker: ["Ticker", "M0 8h6v8H0zM8 8h8v8H8zM18 8h6v8h-6z"],
};
const TABS = ["Content", "Look", "Back"] as const;

export function HeroPanel({ hero, pictures, focus, onChange, onUpload, undo, redo }: {
  hero: Hero;
  pictures: string[];
  /** The part that was clicked on the page. */
  focus: { name: string; at: number } | null;
  onChange: (patch: Partial<Hero>) => void;
  onUpload: (file: File) => Promise<{ url?: string; error?: string }>;
  undo: () => void;
  redo: () => void;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Content");
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [seen, setSeen] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  if (focus && focus.at !== seen) {
    setSeen(focus.at);
    if (focus.name) setTab("Content");
  }
  useEffect(() => {
    if (!focus?.name) return;
    const field = panel.current?.querySelector<HTMLElement>(`[name="hero-${focus.name}"]`);
    field?.scrollIntoView({ block: "center" });
    field?.focus({ preventScroll: true });
  }, [focus]);

  const upload = async (key: "photo" | "bgImage", file?: File) => {
    if (!file) return;
    setError("");
    const { url, error: why } = await onUpload(file);
    if (url) onChange(key === "photo" ? { photo: url } : { bgImage: url, back: "image" });
    else setError(why ?? "That did not upload. Try again.");
  };
  const pictureField = (key: "photo" | "bgImage", none: string) => (
    <>
      <div className="hx-pics">
        <button type="button" className="hx-none" aria-pressed={!hero[key]} onClick={() => onChange({ [key]: "" })}>{none}</button>
        {pictures.map((url, at) => <button key={url} type="button" aria-label={`Picture ${at + 1}`} aria-pressed={hero[key] === url} style={{ backgroundImage: `url("${url}")` }} onClick={() => onChange({ [key]: url })} />)}
      </div>
      <label className="wide hx-up">Upload a picture<input type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif" hidden onChange={(event) => void upload(key, event.target.files?.[0])} /></label>
    </>
  );
  const setButton = (at: number, patch: Partial<Hero["buttons"][number]>) => onChange({ buttons: hero.buttons.map((row, i) => (i === at ? { ...row, ...patch } : row)) });
  const setLink = (at: number, url: string) => onChange({ links: hero.links.map((row, i) => (i === at ? url : row)) });
  const bad = (url: string) => (url.trim() && !safeLink(url) ? true : undefined);

  return (
    <div id="heropanel" ref={panel} className="panel" role="dialog" aria-label="Hero">
      <div className="undo">
        <button type="button" onClick={undo}>Undo</button>
        <button type="button" onClick={redo}>Redo</button>
      </div>
      <label className="hx-switch"><span>Show hero</span><input type="checkbox" role="switch" checked={hero.on} onChange={(event) => onChange({ on: event.target.checked })} /></label>
      {hero.on && (
        <>
          <div className="hx-styles" role="group" aria-label="Hero style">
            {HERO_STYLES.map((id) => (
              <button key={id} type="button" aria-pressed={hero.style === id} onClick={() => onChange({ style: id, ...HERO_PRESETS[id] })}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d={STYLES[id][1]} /></svg>
                {STYLES[id][0]}
              </button>
            ))}
          </div>
          <div className="seg">
            {TABS.map((name) => <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}>{name === "Back" ? "Background" : name}</button>)}
          </div>
          {error && <p className="hx-err" role="alert">{error}</p>}
          {tab === "Content" && (
            <>
              <label className="field">Small line above<input name="hero-kicker" value={hero.kicker} maxLength={120} onChange={(event) => onChange({ kicker: event.target.value })} /></label>
              <label className="field">Title<textarea name="hero-title" value={hero.title} maxLength={160} onChange={(event) => onChange({ title: event.target.value })} /></label>
              <label className="field">Text<textarea name="hero-text" value={hero.text} maxLength={600} onChange={(event) => onChange({ text: event.target.value })} /></label>
              <h3>Buttons</h3>
              {hero.buttons.map((row, at) => (
                <div className="hx-pair" key={at}>
                  <input name={`hero-button-${at}`} aria-label={`Button ${at + 1} label`} placeholder="Label" value={row.label} maxLength={60} onChange={(event) => setButton(at, { label: event.target.value })} />
                  <input aria-label={`Button ${at + 1} link`} placeholder="Link or email" value={row.url} aria-invalid={bad(row.url)} onChange={(event) => setButton(at, { url: event.target.value })} />
                  <button type="button" aria-label={`Remove button ${at + 1}`} onClick={() => onChange({ buttons: hero.buttons.filter((_, i) => i !== at) })}>×</button>
                </div>
              ))}
              {hero.buttons.length < HERO_MAX.buttons && <button className="wide" type="button" onClick={() => onChange({ buttons: [...hero.buttons, { label: "", url: "" }] })}>Add a button</button>}
              <h3>Icon links</h3>
              {hero.links.map((url, at) => (
                <div className="hx-pair one" key={at}>
                  <input name={at ? undefined : "hero-links"} aria-label={`Icon link ${at + 1}`} placeholder="instagram.com/you" value={url} aria-invalid={bad(url)} onChange={(event) => setLink(at, event.target.value)} />
                  <button type="button" aria-label={`Remove icon link ${at + 1}`} onClick={() => onChange({ links: hero.links.filter((_, i) => i !== at) })}>×</button>
                </div>
              ))}
              {hero.links.length < HERO_MAX.links && <button className="wide" type="button" onClick={() => onChange({ links: [...hero.links, ""] })}>Add an icon link</button>}
              <h3>Picture</h3>
              {pictureField("photo", hero.style === "split" ? "Auto" : "None")}
              {(hero.photo || hero.style === "split") && (
                <>
                  <Seg label="Shape" value={hero.photoShape} options={[["circle", "Circle"], ["soft", "Soft"], ["square", "Square"]]} onChange={(value) => onChange({ photoShape: value as Hero["photoShape"] })} />
                  <Range label="Picture size" value={hero.photoSize} min={40} max={480} onChange={(value) => onChange({ photoSize: value })} />
                </>
              )}
            </>
          )}
          {tab === "Look" && (
            <>
              <Seg label="Place" value={hero.place} options={[["above", "Above cards"], ["over", "Over cards"]]} onChange={(value) => onChange(value === "over" ? { place: "over", dark: Math.max(hero.dark, 65) } : { place: "above" })} />
              <Range label="Height" value={hero.height} min={20} max={100} onChange={(value) => onChange({ height: value })} />
              {hero.style !== "ticker" && <Seg label="Align" value={hero.align} options={[["left", "Left"], ["center", "Mid"], ["right", "Right"]]} onChange={(value) => onChange({ align: value as Hero["align"] })} />}
              <Seg label="Position" value={hero.pos} options={[["start", "Top"], ["center", "Mid"], ["end", "Low"]]} onChange={(value) => onChange({ pos: value as Hero["pos"] })} />
              <h3>Title</h3>
              <div className="row">
                <span>Font</span>
                <div className="fonts">
                  {(Object.keys(BASE_FONTS) as (keyof typeof BASE_FONTS)[]).map((name) => <button key={name} type="button" aria-label={`${name} title font`} aria-pressed={hero.font === name} style={{ fontFamily: fontStack(name) }} onClick={() => onChange({ font: name })}>Ag</button>)}
                </div>
              </div>
              {hero.style !== "poster" && <Range label="Size" value={hero.ts} min={24} max={260} onChange={(value) => onChange({ ts: value })} />}
              <Seg label="Weight" value={String(hero.tw)} options={[["400", "Light"], ["500", "Mid"], ["700", "Bold"]]} onChange={(value) => onChange({ tw: Number(value) })} />
              <div className="row"><span>Color</span><input type="color" aria-label="Hero text color" value={hero.tc} onChange={(event) => onChange({ tc: event.target.value })} /></div>
              <div className="row">
                <span>Effect</span>
                <select aria-label="Title effect" value={hero.fx} onChange={(event) => onChange({ fx: event.target.value as Hero["fx"] })}>
                  {([["none", "None"], ["gradient", "Gradient"], ["shine", "Shine"], ["outline", "Outline"], ["glow", "Glow"], ["photo", "Picture inside the letters"]] as const).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </div>
              {(hero.fx === "gradient" || hero.fx === "glow") && <div className="row"><span>Effect color</span><input className="hue" type="range" aria-label="Effect color" min={0} max={360} value={hero.hue} onChange={(event) => onChange({ hue: Number(event.target.value) })} /></div>}
              {hero.style === "ticker" ? <Range label="Speed" value={hero.speed} min={0} max={4} step={0.1} onChange={(value) => onChange({ speed: value })} />
                : <Seg label="Entrance" value={hero.enter} options={[["none", "None"], ["rise", "Rise"], ["blur", "Blur"], ["words", "Words"]]} onChange={(value) => onChange({ enter: value as Hero["enter"] })} />}
              <button className="more" type="button" onClick={() => setMore((value) => !value)}>{more ? "Less" : "More"}</button>
              {more && (
                <>
                  <label className="field">More fonts
                    <select value={hero.font} onChange={(event) => onChange({ font: event.target.value })}>
                      {(Object.keys(BASE_FONTS) as string[]).concat(MORE_FONTS).map((name) => <option key={name}>{name}</option>)}
                    </select>
                  </label>
                  <Seg label="Case" value={hero.tcase} options={[["none", "Aa"], ["uppercase", "AA"], ["lowercase", "aa"]]} onChange={(value) => onChange({ tcase: value as Hero["tcase"] })} />
                  <Range label="Spacing" value={hero.tracking} min={-8} max={20} onChange={(value) => onChange({ tracking: value })} />
                  <Range label="Line height" value={hero.leading} min={0.7} max={1.6} step={0.02} onChange={(value) => onChange({ leading: value })} />
                </>
              )}
              <h3>Text and buttons</h3>
              <Range label="Text size" value={hero.xs} min={12} max={40} onChange={(value) => onChange({ xs: value })} />
              <Seg label="Buttons" value={hero.bs} options={[["solid", "Solid"], ["line", "Line"], ["glass", "Glass"]]} onChange={(value) => onChange({ bs: value as Hero["bs"] })} />
              <div className="row"><span>Button color</span><input type="color" aria-label="Hero button color" value={hero.bc} onChange={(event) => onChange({ bc: event.target.value })} /></div>
              <Range label="Button corners" value={hero.br} min={0} max={30} onChange={(value) => onChange({ br: value })} />
            </>
          )}
          {tab === "Back" && (hero.place === "over" ? (
            <>
              <p>The cards are the background.</p>
              <Range label="Darken" value={hero.dark} min={0} max={95} onChange={(value) => onChange({ dark: value })} />
            </>
          ) : (
            <>
              <Seg label="Fill" value={hero.back} options={[["none", "Page"], ["color", "Color"], ["fx", "Moving"], ["image", "Picture"]]} onChange={(value) => onChange({ back: value as Hero["back"] })} />
              {hero.back === "color" && (
                <>
                  <div className="sw">{BGS.map((bg, at) => <button key={bg} type="button" aria-label={`Hero color ${at + 1}`} aria-pressed={hero.bg === bg} style={{ background: bg }} onClick={() => onChange({ bg })} />)}</div>
                  <div className="row"><span>Any color</span><input type="color" aria-label="Hero background color" value={/^#[0-9a-f]{6}$/i.test(hero.bg) ? hero.bg : "#1d2bd8"} onChange={(event) => onChange({ bg: event.target.value })} /></div>
                </>
              )}
              {hero.back === "fx" && (
                <>
                  <div className="fxs">{BG_FX.filter(Boolean).map((fx) => <button key={fx} type="button" aria-pressed={hero.bgFx === fx} onClick={() => onChange({ bgFx: fx })}><Backdrop fx={fx} hue={hero.bgHue} preview /><span>{FX_NAMES[fx]}</span></button>)}</div>
                  <div className="row"><span>Color</span><input className="hue" type="range" aria-label="Hero backdrop color" min={0} max={360} value={hero.bgHue} onChange={(event) => onChange({ bgHue: Number(event.target.value) })} /></div>
                </>
              )}
              {hero.back === "image" && (
                <>
                  {pictureField("bgImage", "Auto")}
                  <Range label="Darken" value={hero.dark} min={0} max={95} onChange={(value) => onChange({ dark: value })} />
                  <Range label="Blur" value={hero.blur} min={0} max={40} onChange={(value) => onChange({ blur: value })} />
                  <Range label="Move across" value={hero.px} min={0} max={100} onChange={(value) => onChange({ px: value })} />
                  <Range label="Move down" value={hero.py} min={0} max={100} onChange={(value) => onChange({ py: value })} />
                  <Seg label="Slow zoom" value={hero.zoom ? "on" : "off"} options={[["off", "Off"], ["on", "On"]]} onChange={(value) => onChange({ zoom: value === "on" })} />
                </>
              )}
              {hero.back !== "none" && <Seg label="Bottom edge" value={hero.edge} options={[["none", "Straight"], ["fade", "Fade"], ["curve", "Curve"], ["slant", "Slant"]]} onChange={(value) => onChange({ edge: value as Hero["edge"] })} />}
            </>
          ))}
        </>
      )}
    </div>
  );
}
