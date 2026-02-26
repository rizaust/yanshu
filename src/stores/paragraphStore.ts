import { create } from "zustand";
import type { ParagraphData, Alternative, Instruction } from "@/types";

interface ParagraphStore {
  paragraphs: Record<string, ParagraphData>;

  /** Initialize a paragraph entry */
  initParagraph: (id: string, data?: Partial<ParagraphData>) => void;

  /** Remove a paragraph entry */
  removeParagraph: (id: string) => void;

  /** Update source text */
  setSource: (id: string, source: string) => void;

  /** Update compiled reference copy */
  setCompiled: (id: string, compiled: string) => void;

  /** Set alternatives cache */
  setAlternatives: (id: string, alternatives: Alternative[]) => void;

  /** Clear alternatives cache */
  clearAlternatives: (id: string) => void;

  /** Add an instruction record */
  addInstruction: (id: string, instruction: Instruction) => void;

  /** Clear instructions */
  clearInstructions: (id: string) => void;

  /** Bulk load paragraphs from file */
  loadParagraphs: (data: Record<string, ParagraphData>) => void;

  /** Clear all */
  clearAll: () => void;
}

export const useParagraphStore = create<ParagraphStore>((set) => ({
  paragraphs: {},

  initParagraph: (id, data) =>
    set((state) => ({
      paragraphs: {
        ...state.paragraphs,
        [id]: {
          source: data?.source ?? "",
          compiled: data?.compiled ?? "",
          alternatives: data?.alternatives ?? [],
          instructions: data?.instructions ?? [],
        },
      },
    })),

  removeParagraph: (id) =>
    set((state) => {
      const { [id]: _, ...rest } = state.paragraphs;
      return { paragraphs: rest };
    }),

  setSource: (id, source) =>
    set((state) => {
      const existing = state.paragraphs[id] ?? {
        source: "",
        compiled: "",
        alternatives: [],
        instructions: [],
      };
      return {
        paragraphs: {
          ...state.paragraphs,
          [id]: { ...existing, source },
        },
      };
    }),

  setCompiled: (id, compiled) =>
    set((state) => {
      const existing = state.paragraphs[id] ?? {
        source: "",
        compiled: "",
        alternatives: [],
        instructions: [],
      };
      return {
        paragraphs: {
          ...state.paragraphs,
          [id]: { ...existing, compiled },
        },
      };
    }),

  setAlternatives: (id, alternatives) =>
    set((state) => {
      const existing = state.paragraphs[id];
      if (!existing) return state;
      return {
        paragraphs: {
          ...state.paragraphs,
          [id]: { ...existing, alternatives },
        },
      };
    }),

  clearAlternatives: (id) =>
    set((state) => {
      const existing = state.paragraphs[id];
      if (!existing) return state;
      return {
        paragraphs: {
          ...state.paragraphs,
          [id]: { ...existing, alternatives: [] },
        },
      };
    }),

  addInstruction: (id, instruction) =>
    set((state) => {
      const existing = state.paragraphs[id];
      if (!existing) return state;
      return {
        paragraphs: {
          ...state.paragraphs,
          [id]: {
            ...existing,
            instructions: [...existing.instructions, instruction],
          },
        },
      };
    }),

  clearInstructions: (id) =>
    set((state) => {
      const existing = state.paragraphs[id];
      if (!existing) return state;
      return {
        paragraphs: {
          ...state.paragraphs,
          [id]: { ...existing, instructions: [] },
        },
      };
    }),

  loadParagraphs: (data) => set({ paragraphs: data }),

  clearAll: () => set({ paragraphs: {} }),
}));
