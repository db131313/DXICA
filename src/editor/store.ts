import { create } from "zustand";
import type { DesignDoc } from "@/styles/types";

type EditorState = {
  design: DesignDoc;
  past: DesignDoc[];
  future: DesignDoc[];
  setDesign: (design: DesignDoc, record?: boolean) => void;
  undo: () => void;
  redo: () => void;
};

export const useEditorStore = create<EditorState>((set, get) => ({
  design: { themeId: "swiss", layout: "grid", page: {}, types: {}, blocks: {} },
  past: [],
  future: [],
  setDesign: (design, record = true) => {
    const current = get().design;
    set({
      design,
      past: record ? [...get().past, current].slice(-50) : get().past,
      future: record ? [] : get().future,
    });
  },
  undo: () => {
    const { past, design, future } = get();
    const previous = past[past.length - 1];
    if (!previous) return;
    set({ design: previous, past: past.slice(0, -1), future: [design, ...future] });
  },
  redo: () => {
    const { past, design, future } = get();
    const next = future[0];
    if (!next) return;
    set({ design: next, past: [...past, design], future: future.slice(1) });
  },
}));
