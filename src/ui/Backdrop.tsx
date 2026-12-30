import type { CSSProperties } from "react";
import { BG_FX } from "@/styles/registry";

/**
 * Moving backgrounds. CSS only: no canvas, no script, no images.
 * Each one moves a few large layers with transform or opacity, so the browser does the work off the main thread.
 */
export const FX_NAMES: Record<(typeof BG_FX)[number], string> = {
  "": "Still", aurora: "Aurora", lava: "Lava", silk: "Silk", stars: "Stars", horizon: "Horizon", beam: "Beam", dots: "Pulse", rain: "Rain",
};

export function Backdrop({ fx, hue, preview = false }: { fx: string; hue: number; preview?: boolean }) {
  if (!fx) return null;
  return (
    <div className={preview ? "fx fx-mini" : "fx"} data-fx={fx} aria-hidden="true" style={{ "--h": hue } as CSSProperties}>
      <i /><i /><i />
    </div>
  );
}
