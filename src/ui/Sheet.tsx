"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** One modal for the whole app. The native dialog handles focus, Escape and stacking. CSS handles the motion, both in and out. */
export function Sheet({ open, label, onClose, children, className = "", from }: { open: boolean; label: string; onClose: () => void; children: ReactNode; className?: string; /** Screen point the sheet grows out of. */ from?: { x: number; y: number } }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`sheet ${className}`.trim()}
      style={from ? ({ "--from-x": `${from.x - window.innerWidth / 2}px`, "--from-y": `${from.y - window.innerHeight / 2}px` } as React.CSSProperties) : undefined}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="sheet-body">
        <button className="sheet-x" type="button" aria-label="Close" onClick={onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
        {children}
      </div>
    </dialog>
  );
}
