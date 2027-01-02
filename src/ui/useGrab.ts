import { useEffect, type RefObject } from "react";
import type { LayoutId } from "@/styles/registry";
import { SPIN } from "./layouts-more";

export type Cam = { yaw: number; pitch: number; vy: number; vp: number; t: number; pos: number; target: number; lift: number; /** How far the middle of the scene sits below the middle of the screen. */ cy: number; mx: number; my: number; held: boolean };
export const newCam = (layout: LayoutId = "rows"): Cam => ({ yaw: 0, pitch: layout === "orbit" ? -12 : -8, vy: 0, vp: 0, t: 0, pos: 0, target: 0, lift: 0, cy: 0, mx: 0, my: 0, held: false });

/** Pixels the pointer may wander and still count as a click. Fingers are less steady than a mouse. */
const SLOP = { mouse: 5, touch: 10 };

/**
 * Grab anywhere, cards included. A press becomes a click only if the pointer comes up again without travelling.
 * Once it travels, the scene follows the hand, and the click that the browser sends afterwards is thrown away.
 */
export function useGrab(view: RefObject<HTMLElement | null>, cam: RefObject<Cam>, layout: LayoutId, is3d: boolean, sortable = false) {
  useEffect(() => {
    const el = view.current;
    if (!el) return;
    let grab: { id: number; x: number; y: number; sx: number; sy: number; at: number; slop: number; on: boolean } | null = null;
    let swallow = false;

    const steer = (dx: number, dy: number, dt: number) => {
      const c = cam.current;
      const f = Math.min(1, 16 / Math.max(dt, 1));
      if (SPIN.has(layout)) {
        c.yaw += dx * 0.26;
        c.vy = c.vy * 0.4 + dx * 0.26 * f * 0.6;
        if (layout === "helix" || layout === "vortex") c.lift += dy;
        else {
          c.pitch = Math.max(-70, Math.min(70, c.pitch - dy * 0.2));
          c.vp = c.vp * 0.4 - dy * 0.2 * f * 0.6;
        }
        if (layout === "swell") c.t -= dx * 0.004;
      } else {
        const step = layout === "deck" || layout === "arc" ? -dx / 170 : layout === "stack" ? (dy - dx) / 170 : layout === "drift" ? dy / 90 : layout === "magnet" ? -dx / 60 : layout === "cascade" ? dy / 90 : (dy - dx) / 90;
        c.target += step;
        c.pos += step;
        c.vy = c.vy * 0.4 + step * f * 0.6;
      }
    };
    const down = (event: PointerEvent) => {
      swallow = false;
      if (event.button !== 0 || !event.isPrimary) return;
      if (!is3d && sortable && (event.target as HTMLElement).closest(".front")) return; // Dragging a card here moves the card. See CardTools.
      if (!is3d && event.pointerType !== "mouse") return; // A finger already scrolls a flat page.
      grab = { id: event.pointerId, x: event.clientX, y: event.clientY, sx: event.clientX, sy: event.clientY, at: event.timeStamp, slop: event.pointerType === "mouse" ? SLOP.mouse : SLOP.touch, on: false };
      cam.current.held = true;
      cam.current.vy = cam.current.vp = 0;
    };
    const move = (event: PointerEvent) => {
      cam.current.mx = event.clientX - window.innerWidth / 2;
      cam.current.my = event.clientY - window.innerHeight / 2 - cam.current.cy;
      if (!grab || event.pointerId !== grab.id) return;
      if (!grab.on) {
        if (Math.hypot(event.clientX - grab.sx, event.clientY - grab.sy) < grab.slop) return;
        grab.on = true;
        el.setPointerCapture(event.pointerId); // Keeps the drag alive outside the window and over other cards.
        document.body.classList.add("grabbing");
      }
      const dx = event.clientX - grab.x;
      const dy = event.clientY - grab.y;
      if (is3d) steer(dx, dy, event.timeStamp - grab.at);
      else window.scrollBy(0, -dy);
      grab.x = event.clientX;
      grab.y = event.clientY;
      grab.at = event.timeStamp;
    };
    const up = (event: PointerEvent) => {
      if (!grab || event.pointerId !== grab.id) return;
      swallow = grab.on;
      if (event.timeStamp - grab.at > 80) cam.current.vy = cam.current.vp = 0; // Held still before letting go: no throw.
      grab = null;
      cam.current.held = false;
      document.body.classList.remove("grabbing");
      setTimeout(() => (swallow = false), 0);
    };
    const click = (event: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      event.preventDefault();
      event.stopPropagation();
    };
    const noDrag = (event: DragEvent) => event.preventDefault(); // Without this the browser starts dragging the link itself.
    const wheel = (event: WheelEvent) => {
      if (!is3d) return;
      event.preventDefault();
      const c = cam.current;
      const d = Math.max(-60, Math.min(60, event.deltaY + event.deltaX));
      if (layout === "helix" || layout === "vortex") c.lift -= d * 0.8;
      else if (SPIN.has(layout)) c.vy += d * 0.02;
      else c.target += d * 0.012;
    };
    const key = (event: KeyboardEvent) => {
      const at = document.activeElement;
      if (!is3d || (at instanceof HTMLElement && at.closest("input,textarea,select,#menu,#backs,.panel,dialog"))) return;
      const c = cam.current;
      const x = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      const y = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
      if (!x && !y) return;
      event.preventDefault();
      if (SPIN.has(layout)) {
        c.vy -= x * 1.6;
        if (layout === "helix" || layout === "vortex") c.lift -= y * 60;
        else c.vp += y * 0.9;
      } else c.target += x + y;
    };

    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("click", click, true);
    el.addEventListener("dragstart", noDrag);
    el.addEventListener("wheel", wheel, { passive: false });
    window.addEventListener("keydown", key);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("click", click, true);
      el.removeEventListener("dragstart", noDrag);
      el.removeEventListener("wheel", wheel);
      window.removeEventListener("keydown", key);
      document.body.classList.remove("grabbing");
    };
  }, [view, cam, layout, is3d, sortable]);
}
