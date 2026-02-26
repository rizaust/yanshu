import { useState } from "react";
import { useConfigStore } from "@/stores/configStore";
import { useUIStore } from "@/stores/uiStore";

export function SettingsPanel() {
  const settingsOpen = useUIStore((s) => s.settingsOpen);
  const setSettingsOpen = useUIStore((s) => s.setSettingsOpen);
  const config = useConfigStore((s) => s.config);
  const updateAIProvider = useConfigStore((s) => s.updateAIProvider);
  const updateEditorConfig = useConfigStore((s) => s.updateEditorConfig);
  const updateExportConfig = useConfigStore((s) => s.updateExportConfig);

  const [testStatus, setTestStatus] = useState<
    "idle" | "testing" | "success" | "error"
  >("idle");

  if (!settingsOpen) return null;

  const provider = config.ai.providers[0];
  if (!provider) return null;

  return (
    <div className="fixed inset-0 bg-black/30 z-50 flex items-center justify-center">
      <div className="bg-white rounded-xl shadow-2xl w-[600px] max-h-[80vh] overflow-y-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <h2 className="text-lg font-semibold">设置</h2>
          <button
            className="text-gray-400 hover:text-gray-600 text-xl"
            onClick={() => setSettingsOpen(false)}
          >
            &times;
          </button>
        </div>

        <div className="px-6 py-4 space-y-6">
          {/* AI Service */}
          <section>
            <h3 className="text-sm font-medium text-gray-700 mb-3">
              AI 服务
            </h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-gray-500 block mb-1">
                  服务商
                </label>
                <input
                  type="text"
                  className="w-full border border-gray-200 rounded px-3 py-1.5 text-sm"
                  value={provider.name}
                  onChange={(e) =>
                    updateAIProvider(provider.id, { name: e.target.value })
                  }
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">
                  API 端点
                </label>
                <input
                  type="text"
                  className="w-full border border-gray-200 rounded px-3 py-1.5 text-sm font-mono"
                  value={provider.endpoint}
                  onChange={(e) =>
                    updateAIProvider(provider.id, {
                      endpoint: e.target.value,
                    })
                  }
                />
              </div>
              <div>
                <label className="text-xs text-gray-500 block mb-1">
                  API Key
                </label>
                <input
                  type="password"
                  className="w-full border border-gray-200 rounded px-3 py-1.5 text-sm font-mono"
                  placeholder="未填写则使用环境变量"
                  value={provider.api_key}
                  onChange={(e) =>
                    updateAIProvider(provider.id, {
                      api_key: e.target.value,
                    })
                  }
                />
              </div>
              <div>
                <button
                  className={`text-xs px-3 py-1.5 rounded border ${
                    testStatus === "success"
                      ? "border-green-300 text-green-600 bg-green-50"
                      : testStatus === "error"
                        ? "border-red-300 text-red-600 bg-red-50"
                        : testStatus === "testing"
                          ? "border-blue-300 text-blue-600 bg-blue-50"
                          : "border-gray-200 text-gray-600 hover:bg-gray-50"
                  }`}
                  onClick={async () => {
                    setTestStatus("testing");
                    try {
                      // Simple test: try listing models
                      const res = await fetch(
                        `${provider.endpoint}/models`,
                        {
                          headers: provider.api_key
                            ? {
                                Authorization: `Bearer ${provider.api_key}`,
                              }
                            : {},
                        },
                      );
                      setTestStatus(res.ok ? "success" : "error");
                    } catch {
                      setTestStatus("error");
                    }
                    setTimeout(() => setTestStatus("idle"), 3000);
                  }}
                  disabled={testStatus === "testing"}
                >
                  {testStatus === "testing"
                    ? "测试中..."
                    : testStatus === "success"
                      ? "连接成功"
                      : testStatus === "error"
                        ? "连接失败"
                        : "测试连接"}
                </button>
              </div>

              <div className="pt-2 space-y-2">
                <div className="text-xs text-gray-500 mb-1">模型配置</div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500 w-16">编译</span>
                  <input
                    type="text"
                    className="flex-1 border border-gray-200 rounded px-3 py-1 text-sm font-mono"
                    value={provider.models.compile}
                    onChange={(e) =>
                      updateAIProvider(provider.id, {
                        models: {
                          ...provider.models,
                          compile: e.target.value,
                        },
                      })
                    }
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500 w-16">风格</span>
                  <input
                    type="text"
                    className="flex-1 border border-gray-200 rounded px-3 py-1 text-sm font-mono"
                    value={provider.models.alternatives}
                    onChange={(e) =>
                      updateAIProvider(provider.id, {
                        models: {
                          ...provider.models,
                          alternatives: e.target.value,
                        },
                      })
                    }
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500 w-16">指令</span>
                  <input
                    type="text"
                    className="flex-1 border border-gray-200 rounded px-3 py-1 text-sm font-mono"
                    value={provider.models.instruction}
                    onChange={(e) =>
                      updateAIProvider(provider.id, {
                        models: {
                          ...provider.models,
                          instruction: e.target.value,
                        },
                      })
                    }
                  />
                </div>
              </div>
            </div>
          </section>

          {/* Editor settings */}
          <section>
            <h3 className="text-sm font-medium text-gray-700 mb-3">
              编辑器
            </h3>
            <div className="space-y-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={config.editor.auto_compile}
                  onChange={(e) =>
                    updateEditorConfig({
                      auto_compile: e.target.checked,
                    })
                  }
                />
                <span className="text-gray-700">
                  自动编译（光标离开后触发）
                </span>
              </label>
              <div>
                <label className="text-xs text-gray-500 block mb-1">
                  默认风格选项
                </label>
                <input
                  type="text"
                  className="w-full border border-gray-200 rounded px-3 py-1.5 text-sm"
                  value={config.editor.default_styles.join(", ")}
                  onChange={(e) =>
                    updateEditorConfig({
                      default_styles: e.target.value
                        .split(",")
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                />
              </div>
            </div>
          </section>

          {/* Export settings */}
          <section>
            <h3 className="text-sm font-medium text-gray-700 mb-3">
              导出
            </h3>
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500 w-16">PDF 字体</span>
                <input
                  type="text"
                  className="flex-1 border border-gray-200 rounded px-3 py-1.5 text-sm"
                  value={config.export.pdf_font}
                  onChange={(e) =>
                    updateExportConfig({ pdf_font: e.target.value })
                  }
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500 w-16">页边距</span>
                <input
                  type="text"
                  className="flex-1 border border-gray-200 rounded px-3 py-1.5 text-sm"
                  value={config.export.pdf_margin}
                  onChange={(e) =>
                    updateExportConfig({ pdf_margin: e.target.value })
                  }
                />
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
