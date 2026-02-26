import { create } from "zustand";

interface DocumentStore {
  title: string;
  systemPrompt: string;
  filePath: string | null;
  paragraphIds: string[];
  isDirty: boolean;

  setTitle: (title: string) => void;
  setSystemPrompt: (prompt: string) => void;
  setFilePath: (path: string | null) => void;
  setParagraphIds: (ids: string[]) => void;
  setDirty: (dirty: boolean) => void;
  reset: () => void;
}

export const useDocumentStore = create<DocumentStore>((set) => ({
  title: "",
  systemPrompt: "",
  filePath: null,
  paragraphIds: [],
  isDirty: false,

  setTitle: (title) => set({ title, isDirty: true }),
  setSystemPrompt: (systemPrompt) => set({ systemPrompt, isDirty: true }),
  setFilePath: (filePath) => set({ filePath }),
  setParagraphIds: (paragraphIds) => set({ paragraphIds }),
  setDirty: (isDirty) => set({ isDirty }),
  reset: () =>
    set({
      title: "",
      systemPrompt: "",
      filePath: null,
      paragraphIds: [],
      isDirty: false,
    }),
}));
