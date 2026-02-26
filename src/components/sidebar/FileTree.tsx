import { useState, useEffect, useCallback } from "react";
import type { FileEntry } from "@/services/fileService";
import { scanDirectory } from "@/services/fileService";

interface FileTreeProps {
  rootPath: string | null;
  currentFilePath: string | null;
  onFileSelect: (path: string) => void;
  onNewFile: (dirPath: string) => void;
  onNewFolder: (dirPath: string) => void;
}

export function FileTree({
  rootPath,
  currentFilePath,
  onFileSelect,
}: FileTreeProps) {
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(new Set());

  const loadEntries = useCallback(async () => {
    if (!rootPath) return;
    try {
      const result = await scanDirectory(rootPath);
      setEntries(result);
    } catch (e) {
      console.error("Failed to scan directory:", e);
    }
  }, [rootPath]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  const toggleDir = useCallback((path: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(path)) {
        next.delete(path);
      } else {
        next.add(path);
      }
      return next;
    });
  }, []);

  const renderEntry = (entry: FileEntry, depth: number) => {
    const isExpanded = expandedDirs.has(entry.path);
    const isActive = entry.path === currentFilePath;

    if (entry.is_dir) {
      return (
        <div key={entry.path}>
          <button
            className={`w-full text-left px-2 py-1 text-sm hover:bg-gray-100 flex items-center gap-1`}
            style={{ paddingLeft: `${depth * 16 + 8}px` }}
            onClick={() => toggleDir(entry.path)}
          >
            <span className="text-xs text-gray-400">
              {isExpanded ? "▼" : "▶"}
            </span>
            <span className="text-gray-600 truncate">{entry.name}</span>
          </button>
          {isExpanded &&
            entry.children?.map((child) => renderEntry(child, depth + 1))}
        </div>
      );
    }

    return (
      <button
        key={entry.path}
        className={`w-full text-left px-2 py-1 text-sm hover:bg-gray-100 truncate ${
          isActive ? "bg-blue-50 text-blue-600 font-medium" : "text-gray-700"
        }`}
        style={{ paddingLeft: `${depth * 16 + 24}px` }}
        onClick={() => onFileSelect(entry.path)}
      >
        {entry.name.replace(".yanshu", "")}
      </button>
    );
  };

  if (!rootPath) {
    return (
      <div className="p-4 text-sm text-gray-400 text-center">
        打开文件夹以浏览文档
      </div>
    );
  }

  if (entries.length === 0) {
    return (
      <div className="p-4 text-sm text-gray-400 text-center">
        没有 .yanshu 文件
      </div>
    );
  }

  return (
    <div className="py-1">
      {entries.map((entry) => renderEntry(entry, 0))}
    </div>
  );
}
