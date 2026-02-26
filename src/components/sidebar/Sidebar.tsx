import { useUIStore } from "@/stores/uiStore";
import { useDocumentStore } from "@/stores/documentStore";
import { FileTree } from "./FileTree";
import { useState, useRef, useCallback } from "react";

interface SidebarProps {
  onFileSelect: (path: string) => void;
  onNewFile: (filePath: string) => void;
}

export function Sidebar({ onFileSelect, onNewFile }: SidebarProps) {
  const sidebarOpen = useUIStore((s) => s.sidebarOpen);
  const currentFilePath = useDocumentStore((s) => s.filePath);
  const [rootPath, setRootPath] = useState<string | null>(null);
  const [showNewFileInput, setShowNewFileInput] = useState(false);
  const [newFileName, setNewFileName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const refreshFileList = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  const handleCreateFile = useCallback(() => {
    const name = newFileName.trim();
    if (!name || !rootPath) return;
    const fileName = name.endsWith(".yanshu") ? name : `${name}.yanshu`;
    const filePath = `${rootPath}/${fileName}`;
    onNewFile(filePath);
    setNewFileName("");
    setShowNewFileInput(false);
    // Refresh file list after a short delay to let the file be created
    setTimeout(refreshFileList, 200);
  }, [newFileName, rootPath, onNewFile, refreshFileList]);

  if (!sidebarOpen) return null;

  return (
    <div className="w-56 border-r border-gray-200 flex flex-col bg-gray-50 shrink-0">
      <div className="px-3 py-2 border-b border-gray-200">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-gray-600">文件</span>
          <div className="flex items-center gap-2">
            {rootPath && (
              <button
                className="text-xs text-gray-400 hover:text-gray-600"
                onClick={() => {
                  setShowNewFileInput(true);
                  setTimeout(() => inputRef.current?.focus(), 0);
                }}
              >
                新建
              </button>
            )}
            <button
              className="text-xs text-gray-400 hover:text-gray-600"
              onClick={async () => {
                try {
                  const { open } = await import(
                    "@tauri-apps/plugin-dialog"
                  );
                  const selected = await open({ directory: true });
                  if (selected) {
                    setRootPath(selected as string);
                  }
                } catch {
                  // Dialog plugin not available, ignore
                }
              }}
            >
              打开文件夹
            </button>
          </div>
        </div>

        {/* Inline new file input */}
        {showNewFileInput && (
          <div className="mt-2 flex gap-1">
            <input
              ref={inputRef}
              className="flex-1 text-xs border border-gray-300 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-300"
              placeholder="文件名"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleCreateFile();
                if (e.key === "Escape") {
                  setShowNewFileInput(false);
                  setNewFileName("");
                }
              }}
              onBlur={() => {
                if (!newFileName.trim()) {
                  setShowNewFileInput(false);
                  setNewFileName("");
                }
              }}
            />
            <button
              className="text-xs px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleCreateFile}
            >
              创建
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        <FileTree
          key={refreshKey}
          rootPath={rootPath}
          currentFilePath={currentFilePath}
          onFileSelect={onFileSelect}
          onNewFile={onNewFile}
          onNewFolder={() => {}}
        />
      </div>
    </div>
  );
}
