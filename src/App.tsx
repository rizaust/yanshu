import { useCallback, useEffect, useRef, useState } from "react";
import { Editor } from "@/components/editor/Editor";
import { Sidebar } from "@/components/sidebar/Sidebar";
import { SettingsPanel } from "@/components/settings/SettingsPanel";
import { useDocumentStore } from "@/stores/documentStore";
import { useUIStore } from "@/stores/uiStore";
import type { Editor as TipTapEditor } from "@tiptap/core";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import {
  loadDocument,
  createNewDocument,
  saveCurrentDocument,
} from "@/services/documentService";
import { exportMarkdown } from "@/services/exportService";
import { nodeToText } from "@/services/utils";
import {
  startRecompile,
  cancelRecompile,
  type RecompileStrategy,
} from "@/services/recompileService";

function App() {
  const title = useDocumentStore((s) => s.title);
  const systemPrompt = useDocumentStore((s) => s.systemPrompt);
  const setSystemPrompt = useDocumentStore((s) => s.setSystemPrompt);
  const setSettingsOpen = useUIStore((s) => s.setSettingsOpen);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);

  const editorRef = useRef<TipTapEditor | null>(null);
  useKeyboardShortcuts(editorRef.current);
  const [wordCount, setWordCount] = useState(0);
  const [paragraphCount, setParagraphCount] = useState(1);
  const [compiledCount, setCompiledCount] = useState(0);

  // Recompile state
  const [isRecompiling, setIsRecompiling] = useState(false);
  const [recompileProgress, setRecompileProgress] = useState("");
  const [showRecompileDialog, setShowRecompileDialog] = useState(false);

  const hasEditedParagraphs = useCallback((): boolean => {
    const editor = editorRef.current;
    if (!editor) return false;
    let found = false;
    editor.state.doc.forEach((node) => {
      if (node.type.name === "compileParagraph" && node.attrs.status === "edited") {
        found = true;
      }
    });
    return found;
  }, []);

  const doRecompile = useCallback(
    (strategy: RecompileStrategy) => {
      const editor = editorRef.current;
      if (!editor) return;
      setShowRecompileDialog(false);
      if (strategy === "cancel") return;

      setIsRecompiling(true);
      setRecompileProgress("准备中...");

      const focusedId = useUIStore.getState().focusedParagraphId;
      startRecompile(
        editor,
        useDocumentStore.getState().systemPrompt,
        strategy,
        focusedId,
        (progress) => {
          setRecompileProgress(`${progress.current}/${progress.total}`);
        },
        () => {
          setIsRecompiling(false);
          setRecompileProgress("");
        },
      );
    },
    [],
  );

  const handleRecompileClick = useCallback(() => {
    if (isRecompiling) {
      cancelRecompile();
      setIsRecompiling(false);
      setRecompileProgress("");
      return;
    }
    if (hasEditedParagraphs()) {
      setShowRecompileDialog(true);
    } else {
      doRecompile("all");
    }
  }, [isRecompiling, hasEditedParagraphs, doRecompile]);

  // Auto-save: debounce timer ref
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const AUTO_SAVE_DELAY = 3000; // 3 seconds after last change

  const scheduleAutoSave = useCallback((editor: TipTapEditor) => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = setTimeout(() => {
      const { filePath: fp, isDirty } = useDocumentStore.getState();
      if (fp && isDirty) {
        saveCurrentDocument(editor, fp).catch(console.error);
      }
    }, AUTO_SAVE_DELAY);
  }, []);

  // Clean up auto-save timer on unmount
  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, []);

  const handleEditorReady = useCallback((editor: TipTapEditor) => {
    editorRef.current = editor;

    const updateStats = () => {
      const { doc } = editor.state;
      let words = 0;
      let paragraphs = 0;
      let compiled = 0;

      doc.forEach((node) => {
        if (node.type.name === "compileParagraph") {
          paragraphs++;
          words += nodeToText(node).length;
          if (
            node.attrs.status === "compiled" ||
            node.attrs.status === "edited"
          ) {
            compiled++;
          }
        }
      });

      setWordCount(words);
      setParagraphCount(paragraphs);
      setCompiledCount(compiled);
    };

    const handleUpdate = () => {
      updateStats();
      useDocumentStore.getState().setDirty(true);
      scheduleAutoSave(editor);
    };

    editor.on("update", handleUpdate);
    editor.on("selectionUpdate", updateStats);
    updateStats();
  }, [scheduleAutoSave]);

  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Top bar */}
      <header className="h-12 border-b border-gray-200 flex items-center px-4 shrink-0 justify-between">
        <div className="flex items-center gap-3">
          <button
            className="text-gray-400 hover:text-gray-600 text-sm"
            onClick={toggleSidebar}
          >
            {sidebarOpen ? "◁" : "▷"}
          </button>
          <h1 className="text-lg font-semibold text-gray-800">
            {title || "言述"}
          </h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            className="text-sm text-gray-500 hover:text-gray-700 px-2 py-1"
            onClick={() => {
              if (editorRef.current) {
                exportMarkdown(editorRef.current);
              }
            }}
          >
            导出
          </button>
          <button
            className="text-sm text-gray-500 hover:text-gray-700 px-2 py-1"
            onClick={() => setSettingsOpen(true)}
          >
            设置
          </button>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 flex overflow-hidden">
        {/* Sidebar */}
        <Sidebar
          onFileSelect={(path) => {
            if (editorRef.current) {
              loadDocument(editorRef.current, path).catch(console.error);
            }
          }}
          onNewFile={async (filePath) => {
            if (filePath && editorRef.current) {
              try {
                await createNewDocument(
                  editorRef.current,
                  filePath,
                  "未命名文档",
                  "",
                );
              } catch (e) {
                console.error("Failed to create document:", e);
              }
            }
          }}
        />

        {/* Editor area */}
        <div className="flex-1 flex flex-col max-w-4xl mx-auto w-full">
          {/* Global prompt */}
          <div className="px-8 pt-6 pb-2">
            <div className="flex items-center justify-between mb-1">
              <label className="text-sm text-gray-500">
                文档用途
              </label>
              <button
                className={`text-xs px-3 py-1 rounded transition-colors ${
                  isRecompiling
                    ? "bg-red-50 text-red-500 hover:bg-red-100 border border-red-200"
                    : "bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200"
                }`}
                onClick={handleRecompileClick}
              >
                {isRecompiling ? `取消编译 (${recompileProgress})` : "全部重编译"}
              </button>
            </div>
            <textarea
              className="w-full border border-gray-200 rounded-lg p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-blue-200 transition-shadow"
              rows={2}
              placeholder="描述这篇文档的用途，例如：给VP看的季度运营复盘报告..."
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
            />
          </div>

          {/* Recompile strategy dialog */}
          {showRecompileDialog && (
            <div className="mx-8 mb-2 bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm">
              <p className="text-amber-800 mb-3">
                文档中有手动修改过的段落。请选择重编译策略：
              </p>
              <div className="flex gap-2">
                <button
                  className="px-3 py-1.5 bg-blue-500 text-white rounded text-xs hover:bg-blue-600"
                  onClick={() => doRecompile("all")}
                >
                  全部重编译
                </button>
                <button
                  className="px-3 py-1.5 bg-white border border-gray-300 rounded text-xs hover:bg-gray-50"
                  onClick={() => doRecompile("skip_edited")}
                >
                  跳过已修改
                </button>
                <button
                  className="px-3 py-1.5 bg-white border border-gray-300 rounded text-xs hover:bg-gray-50"
                  onClick={() => {
                    setShowRecompileDialog(false);
                  }}
                >
                  取消
                </button>
              </div>
            </div>
          )}

          {/* Divider */}
          <div className="mx-8 border-t border-gray-100" />

          {/* Editor */}
          <div className="flex-1 px-4 py-4 overflow-y-auto">
            <Editor onEditorReady={handleEditorReady} />
          </div>
        </div>
      </main>

      {/* Status bar */}
      <footer className="h-8 border-t border-gray-200 flex items-center px-4 text-xs text-gray-400 shrink-0 gap-4">
        <span>字数: {wordCount.toLocaleString()}</span>
        <span>段落: {paragraphCount}</span>
        <span>
          已编译: {compiledCount}/{paragraphCount}
        </span>
      </footer>

      {/* Settings modal */}
      <SettingsPanel />
    </div>
  );
}

export default App;
