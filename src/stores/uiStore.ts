import { create } from "zustand";

interface UIStore {
  sidebarOpen: boolean;
  focusedParagraphId: string | null;
  hoveredParagraphId: string | null;
  settingsOpen: boolean;

  toggleSidebar: () => void;
  setSidebarOpen: (open: boolean) => void;
  setFocusedParagraphId: (id: string | null) => void;
  setHoveredParagraphId: (id: string | null) => void;
  setSettingsOpen: (open: boolean) => void;
}

export const useUIStore = create<UIStore>((set) => ({
  sidebarOpen: true,
  focusedParagraphId: null,
  hoveredParagraphId: null,
  settingsOpen: false,

  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
  setFocusedParagraphId: (focusedParagraphId) => set({ focusedParagraphId }),
  setHoveredParagraphId: (hoveredParagraphId) => set({ hoveredParagraphId }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
}));
