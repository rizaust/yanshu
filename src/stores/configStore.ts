import { create } from "zustand";
import type { AppConfig } from "@/types";

const DEFAULT_CONFIG: AppConfig = {
  ai: {
    providers: [
      {
        id: "default",
        name: "OpenAI",
        endpoint: "https://api.openai.com/v1",
        api_key: "",
        models: {
          compile: "gpt-4o",
          alternatives: "gpt-4o-mini",
          instruction: "gpt-4o",
        },
      },
    ],
    active_provider: "default",
  },
  editor: {
    auto_compile: true,
    default_styles: ["正式", "简洁", "带数据感"],
  },
  export: {
    pdf_font: "思源宋体",
    pdf_margin: "2cm",
  },
};

interface ConfigStore {
  config: AppConfig;
  setConfig: (config: AppConfig) => void;
  updateAIProvider: (providerId: string, updates: Partial<AppConfig["ai"]["providers"][number]>) => void;
  updateEditorConfig: (updates: Partial<AppConfig["editor"]>) => void;
  updateExportConfig: (updates: Partial<AppConfig["export"]>) => void;
  getActiveProvider: () => AppConfig["ai"]["providers"][number] | undefined;
}

export const useConfigStore = create<ConfigStore>((set, get) => ({
  config: DEFAULT_CONFIG,

  setConfig: (config) => set({ config }),

  updateAIProvider: (providerId, updates) =>
    set((state) => ({
      config: {
        ...state.config,
        ai: {
          ...state.config.ai,
          providers: state.config.ai.providers.map((p) =>
            p.id === providerId ? { ...p, ...updates } : p,
          ),
        },
      },
    })),

  updateEditorConfig: (updates) =>
    set((state) => ({
      config: {
        ...state.config,
        editor: { ...state.config.editor, ...updates },
      },
    })),

  updateExportConfig: (updates) =>
    set((state) => ({
      config: {
        ...state.config,
        export: { ...state.config.export, ...updates },
      },
    })),

  getActiveProvider: () => {
    const { config } = get();
    return config.ai.providers.find((p) => p.id === config.ai.active_provider);
  },
}));
