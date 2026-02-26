import { useCallback, useRef, useState } from "react";
import { Editor } from "@/components/editor/Editor";
import { Sidebar } from "@/components/sidebar/Sidebar";
import { SettingsPanel } from "@/components/settings/SettingsPanel";
import { useDocumentStore } from "@/stores/documentStore";
import { useUIStore } from "@/stores/uiStore";
import type { Editor as TipTapEditor } from "@tiptap/core";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { loadDocument, createNewDocument } from "@/services/documentService";
import { exportMarkdown } from "@/services/exportService";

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
          words += node.textContent.length;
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

    editor.on("update", updateStats);
    editor.on("selectionUpdate", updateStats);
    updateStats();
  }, []);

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
            <label className="text-sm text-gray-500 mb-1 block">
              文档用途
            </label>
            <textarea
              className="w-full border border-gray-200 rounded-lg p-3 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-blue-200 transition-shadow"
              rows={2}
              placeholder="描述这篇文档的用途，例如：给VP看的季度运营复盘报告..."
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
            />
          </div>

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
