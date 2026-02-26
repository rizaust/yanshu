import { useEffect, useCallback } from "react";
import type { Editor } from "@tiptap/core";
import { useUIStore } from "@/stores/uiStore";
import { useDocumentStore } from "@/stores/documentStore";
import { saveCurrentDocument } from "@/services/documentService";
import { exportMarkdown } from "@/services/exportService";
import { cancelCompile } from "@/services/compileService";

export function useKeyboardShortcuts(editor: Editor | null) {
  const setSettingsOpen = useUIStore((s) => s.setSettingsOpen);
  const settingsOpen = useUIStore((s) => s.settingsOpen);
  const filePath = useDocumentStore((s) => s.filePath);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const isMod = e.metaKey || e.ctrlKey;

      // Ctrl+S / Cmd+S - Save
      if (isMod && e.key === "s") {
        e.preventDefault();
        if (editor && filePath) {
          saveCurrentDocument(editor, filePath).catch(console.error);
        }
        return;
      }

      // Ctrl+E / Cmd+E - Export markdown
      if (isMod && e.key === "e") {
        e.preventDefault();
        if (editor) {
          exportMarkdown(editor);
        }
        return;
      }

      // Ctrl+, / Cmd+, - Settings
      if (isMod && e.key === ",") {
        e.preventDefault();
        setSettingsOpen(true);
        return;
      }

      // Escape - Close settings / cancel compilation
      if (e.key === "Escape") {
        if (settingsOpen) {
          setSettingsOpen(false);
          return;
        }
        // Cancel compilation of focused paragraph
        const focusedId = useUIStore.getState().focusedParagraphId;
        if (focusedId) {
          cancelCompile(focusedId);
        }
        return;
      }
    },
    [editor, filePath, setSettingsOpen, settingsOpen],
  );

  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);
}
