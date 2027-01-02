"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

/**
 * One small toolbar that sits on whichever card is under the pointer: move, edit, delete.
 * It is drawn on the screen, not inside the card, so it stays upright, readable and the same size on a turning 3D card.
 *
 * Moving a card:
 * - Flat layouts: drag the card itself. On a touch screen, hold it first, because a plain swipe scrolls the page.
 * - 3D layouts: drag the move button, because dragging a card turns the scene.
 * On a touch screen, holding a card also shows the toolbar.
 */

const GRIP = "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01";
const PENCIL = "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3";
const BIN = "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5";
const HOLD_MS = 380;
const EDGE = 90;

type Point = { x: number; y: number };
type Press = { id: string; pointer: number; start: Point; at: Point; touch: boolean; held: boolean; canMove: boolean; moving: boolean; offset: Point; timer?: ReturnType<typeof setTimeout> };

export type CardToolsProps = {
  view: RefObject<HTMLElement | null>;
  tiles: RefObject<Map<string, HTMLDivElement>>;
  /** The scene stands still while this is true. */
  holdRef: RefObject<boolean>;
  is3d: boolean;
  /** Something else is open on top, so the toolbar stays away. */
  off: boolean;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onMoveStart: () => void;
  /** Called while a card is dragged over a flat page. */
  onMoveOver: (id: string, at: Point) => void;
  /** Called when a card is dropped on another one in a 3D layout. */
  onSwap: (id: string, target: string) => void;
  onMoveCancel: () => void;
  onMoveEnd: () => void;
};

const cardAt = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>(".tile")?.dataset.id ?? null;

export function CardTools(props: CardToolsProps) {
  const { view, tiles, holdRef, is3d, off } = props;
  const [shown, setShown] = useState<string | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  const pinned = useRef(false); // Shown by a long press, so it stays until something else is touched.
  const shownRef = useRef(shown);
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
    shownRef.current = shown;
  });

  // Which card is the mouse on? Checked on a timer because cards also move under a pointer that is still.
  useEffect(() => {
    if (off) {
      pinned.current = false;
      const clear = setTimeout(() => setShown(null), 0);
      return () => clearTimeout(clear);
    }
    let mouse: Point | null = null;
    let over: string | null = null;
    let since = 0;
    const move = (event: PointerEvent) => {
      mouse = event.pointerType === "mouse" ? { x: event.clientX, y: event.clientY } : null;
      if (mouse) pinned.current = false;
    };
    const leave = () => (mouse = null);
    const timer = setInterval(() => {
      if (press.current || pinned.current) return;
      if (mouse && bar.current?.contains(document.elementFromPoint(mouse.x, mouse.y))) return;
      const next = mouse && !document.body.classList.contains("grabbing") ? cardAt(mouse.x, mouse.y) : null;
      if (next !== over) {
        over = next;
        since = performance.now();
      }
      // A short wait, so sweeping the mouse across the page does not make the toolbar flash on every card.
      if (next !== shownRef.current && performance.now() - since >= (next ? 90 : 160)) setShown(next);
    }, 60);
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, [off]);

  // Keep the toolbar on its card.
  useEffect(() => {
    if (!shown) return;
    let frame = 0;
    const follow = () => {
      frame = requestAnimationFrame(follow);
      const node = bar.current;
      const card = tiles.current.get(shown);
      const box = card?.querySelector(".front")?.getBoundingClientRect();
      if (node && press.current?.moving) {
        node.style.visibility = "hidden"; // Still there, because a finger may have started the drag on it.
        return;
      }
      if (!node || !card || !box || card.dataset.off === "1" || box.bottom < 60 || box.top > window.innerHeight) {
        if (!press.current) setShown(null);
        return;
      }
      const w = node.offsetWidth;
      const h = node.offsetHeight;
      const roomy = box.width > w + 24 && box.height > h * 2;
      // On a small card the toolbar sits on the top edge instead, so the card can still be seen and clicked.
      const x = roomy ? box.right - w - 8 : box.left + box.width / 2 - w / 2;
      const y = roomy ? box.top + 8 : box.top - h + 8;
      node.style.transform = `translate(${Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, x)))}px,${Math.round(Math.max(68, Math.min(window.innerHeight - h - 90, y)))}px)`;
      node.style.visibility = "visible";
    };
    frame = requestAnimationFrame(follow);
    return () => {
      cancelAnimationFrame(frame);
      if (!press.current?.moving) holdRef.current = false;
    };
  }, [shown, tiles, holdRef]);

  useEffect(() => {
    const el = view.current;
    if (!el || off) return;
    let swallow = false;
    let scroll = 0;
    let lastOver: Point = { x: -99, y: -99 };
    const mark = (id: string | null) => {
      for (const [key, tile] of tiles.current) tile.classList.toggle("target", key === id);
    };

    const begin = (p: Press) => {
      p.moving = true;
      pinned.current = false;
      holdRef.current = true;
      latest.current.onMoveStart();
      document.body.classList.add("moving");
      const tile = tiles.current.get(p.id);
      const box = tile?.querySelector(".front")?.getBoundingClientRect();
      const node = ghost.current;
      tile?.classList.add("lifted");
      if (!node || !box) return;
      const scale = Math.min(1, 220 / Math.max(box.width, box.height));
      const fx = Math.max(0, Math.min(1, (p.start.x - box.left) / box.width));
      const fy = Math.max(0, Math.min(1, (p.start.y - box.top) / box.height));
      p.offset = { x: fx * box.width * scale, y: fy * box.height * scale };
      node.style.width = `${box.width * scale}px`;
      node.style.height = `${box.height * scale}px`;
      const img = tile?.querySelector<HTMLImageElement>(".pic img");
      const poster = tile?.querySelector<HTMLElement>(".poster");
      node.style.background = img ? `#888 url("${img.currentSrc || img.src}") center/cover` : poster?.style.background || "#888";
      node.textContent = img ? "" : (poster?.textContent ?? "");
      node.hidden = false;
      const tick = () => {
        scroll = requestAnimationFrame(tick);
        if (is3d) return;
        const { y } = p.at;
        const by = y < EDGE + 50 ? (y - EDGE - 50) / 7 : y > window.innerHeight - EDGE ? (y - window.innerHeight + EDGE) / 7 : 0;
        if (!by) return;
        const before = window.scrollY;
        window.scrollBy(0, Math.max(-22, Math.min(22, by)));
        if (window.scrollY !== before) latest.current.onMoveOver(p.id, p.at);
      };
      tick();
    };
    const drag = (p: Press) => {
      if (ghost.current) ghost.current.style.transform = `translate(${p.at.x - p.offset.x}px,${p.at.y - p.offset.y}px) rotate(2deg)`;
      if (is3d) {
        const over = cardAt(p.at.x, p.at.y);
        mark(over === p.id ? null : over);
      } else if (Math.hypot(p.at.x - lastOver.x, p.at.y - lastOver.y) > 6) {
        lastOver = p.at;
        latest.current.onMoveOver(p.id, p.at);
      }
    };
    const end = (cancel: boolean) => {
      const p = press.current;
      press.current = null;
      if (!p) return;
      clearTimeout(p.timer);
      if (!p.moving) return;
      cancelAnimationFrame(scroll);
      if (ghost.current) ghost.current.hidden = true;
      const target = is3d ? cardAt(p.at.x, p.at.y) : null;
      mark(null);
      tiles.current.get(p.id)?.classList.remove("lifted");
      document.body.classList.remove("moving");
      holdRef.current = false;
      setShown(null);
      if (cancel) latest.current.onMoveCancel();
      else if (target && target !== p.id) latest.current.onSwap(p.id, target);
      latest.current.onMoveEnd();
    };

    const down = (event: PointerEvent) => {
      swallow = false;
      if (event.button !== 0 || !event.isPrimary) return;
      const target = event.target as HTMLElement;
      const grip = target.closest("[data-grip]");
      if (!grip && !bar.current?.contains(target)) pinned.current = false;
      const id = grip ? shownRef.current : el.contains(target) ? (target.closest(".front")?.closest<HTMLElement>(".tile")?.dataset.id ?? null) : null;
      if (!id) {
        if (event.pointerType !== "mouse" && !bar.current?.contains(target)) setShown(null);
        return;
      }
      if (grip) event.preventDefault();
      const touch = event.pointerType !== "mouse" && !grip;
      const at = { x: event.clientX, y: event.clientY };
      const p: Press = { id, pointer: event.pointerId, start: at, at, touch, held: !touch, canMove: Boolean(grip) || !is3d, moving: false, offset: { x: 0, y: 0 } };
      if (touch) {
        p.timer = setTimeout(() => {
          p.held = true;
          swallow = true;
          pinned.current = true;
          navigator.vibrate?.(12);
          setShown(id);
        }, HOLD_MS);
      }
      press.current = p;
    };
    const move = (event: PointerEvent) => {
      const p = press.current;
      if (!p || event.pointerId !== p.pointer) return;
      p.at = { x: event.clientX, y: event.clientY };
      if (!p.moving) {
        const far = Math.hypot(p.at.x - p.start.x, p.at.y - p.start.y);
        if (far < (p.touch ? 10 : 6)) return;
        if (!p.held || !p.canMove) {
          // A swipe, or a 3D scene being turned. Not ours.
          clearTimeout(p.timer);
          press.current = null;
          return;
        }
        begin(p);
      }
      drag(p);
    };
    const up = (event: PointerEvent) => {
      const p = press.current;
      if (!p || event.pointerId !== p.pointer) return;
      if (p.moving) swallow = true;
      end(event.type === "pointercancel");
      if (swallow) setTimeout(() => (swallow = false), 60);
    };
    const click = (event: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      event.preventDefault();
      event.stopPropagation();
    };
    // Once a card is held, the finger moves the card and no longer scrolls the page.
    const touchMove = (event: TouchEvent) => {
      if (press.current?.held) event.preventDefault();
    };
    const menu = (event: Event) => {
      if (press.current?.touch) event.preventDefault();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !press.current?.moving) return;
      event.stopImmediatePropagation();
      swallow = true;
      end(true);
    };

    window.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("click", click, true);
    window.addEventListener("keydown", key, true);
    el.addEventListener("touchmove", touchMove, { passive: false });
    el.addEventListener("contextmenu", menu);
    return () => {
      end(true);
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("click", click, true);
      window.removeEventListener("keydown", key, true);
      el.removeEventListener("touchmove", touchMove);
      el.removeEventListener("contextmenu", menu);
    };
  }, [view, tiles, holdRef, is3d, off]);

  return (
    <>
      {shown && !off && (
        <div
          id="tools"
          ref={bar}
          role="toolbar"
          aria-label="Card"
          onPointerEnter={() => (holdRef.current = true)}
          onPointerLeave={() => {
            if (!press.current) holdRef.current = false;
          }}
        >
          <button type="button" data-grip aria-label="Move card" title={is3d ? "Drag onto another card to swap" : "Drag to move"}><Icon d={GRIP} wide /></button>
          <button type="button" aria-label="Edit card" title="Edit" onClick={() => { setShown(null); props.onEdit(shown); }}><Icon d={PENCIL} /></button>
          <button type="button" aria-label="Delete card" title="Delete" onClick={() => { setShown(null); props.onDelete(shown); }}><Icon d={BIN} /></button>
        </div>
      )}
      <div id="ghost" ref={ghost} hidden aria-hidden="true" />
    </>
  );
}

export function Icon({ d, wide = false }: { d: string; wide?: boolean }) {
  return <svg className="line" viewBox="0 0 24 24" aria-hidden="true" strokeWidth={wide ? 3 : 1.8}><path d={d} /></svg>;
}
export const BIN_ICON = BIN;
