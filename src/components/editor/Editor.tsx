import { useEditor, EditorContent } from "@tiptap/react";
import { HardBreak } from "@tiptap/extension-hard-break";
import { Text } from "@tiptap/extension-text";
import { Document } from "@tiptap/extension-document";
import { History } from "@tiptap/extension-history";
import { CompileParagraph } from "./CompileParagraphExtension";
import { useParagraphStore } from "@/stores/paragraphStore";
import { useEffect, useCallback } from "react";
import type { Editor as TipTapEditor } from "@tiptap/core";

// Custom document that only allows compileParagraph nodes
const YanshuDocument = Document.extend({
  content: "compileParagraph+",
});

interface EditorProps {
  onEditorReady?: (editor: TipTapEditor) => void;
}

export function Editor({ onEditorReady }: EditorProps) {
  const initParagraph = useParagraphStore((s) => s.initParagraph);
  const removeParagraph = useParagraphStore((s) => s.removeParagraph);
  const clearAlternatives = useParagraphStore((s) => s.clearAlternatives);
  const clearInstructions = useParagraphStore((s) => s.clearInstructions);

  const handleSplit = useCallback(
    (oldId: string, newId: string) => {
      initParagraph(newId);
      clearAlternatives(oldId);
      clearInstructions(oldId);
    },
    [initParagraph, clearAlternatives, clearInstructions],
  );

  const handleMerge = useCallback(
    (removedId: string, intoId: string) => {
      removeParagraph(removedId);
      clearAlternatives(intoId);
      clearInstructions(intoId);
    },
    [removeParagraph, clearAlternatives, clearInstructions],
  );

  const initialId = "initial";

  const editor = useEditor({
    extensions: [
      YanshuDocument,
      CompileParagraph.configure({
        onSplit: handleSplit,
        onMerge: handleMerge,
      }),
      Text,
      HardBreak,
      History,
    ],
    content: {
      type: "doc",
      content: [
        {
          type: "compileParagraph",
          attrs: {
            id: initialId,
            status: "draft",
          },
        },
      ],
    },
    editorProps: {
      attributes: {
        class:
          "prose prose-lg max-w-none focus:outline-none min-h-[300px] px-4 py-2",
      },
    },
  });

  // Initialize the first paragraph in the store and notify parent
  useEffect(() => {
    if (editor) {
      initParagraph(initialId);
      onEditorReady?.(editor);
    }
  }, [editor, initParagraph, onEditorReady]);

  if (!editor) return null;

  return (
    <div className="editor-container flex-1 overflow-y-auto">
      <EditorContent editor={editor} />
    </div>
  );
}
