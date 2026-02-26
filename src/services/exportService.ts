import type { Editor } from "@tiptap/core";
import type { ParagraphStatus } from "@/types";
import { useDocumentStore } from "@/stores/documentStore";
import { nodeToText } from "./utils";
import { invoke } from "@tauri-apps/api/core";

/**
 * Generate Markdown from the current editor content.
 * Uses ContentHole text (compiled/edited paragraphs).
 * Draft paragraphs are exported as-is with a note.
 */
export function generateMarkdown(editor: Editor): string {
  const title = useDocumentStore.getState().title;
  const lines: string[] = [];

  if (title) {
    lines.push(`# ${title}`, "");
  }

  editor.state.doc.forEach((node) => {
    if (node.type.name !== "compileParagraph") return;

    const status = node.attrs.status as ParagraphStatus;
    const text = nodeToText(node);

    if (!text.trim()) return;

    if (status === "draft") {
      lines.push(`<!-- 未编译 -->${text}`, "");
    } else {
      lines.push(text, "");
    }
  });

  return lines.join("\n");
}

/**
 * Export to Markdown file.
 * Uses Tauri dialog for save path, Rust command for file write.
 */
export async function exportMarkdown(editor: Editor): Promise<void> {
  const markdown = generateMarkdown(editor);

  try {
    const { save } = await import("@tauri-apps/plugin-dialog");

    const path = await save({
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });

    if (path) {
      await invoke("write_text_file", { path, content: markdown });
    }
  } catch (e) {
    console.error("Markdown export failed:", e);
  }
}
