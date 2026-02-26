import type { Editor } from "@tiptap/core";
import type { ParagraphStatus } from "@/types";
import { startCompile } from "./compileService";
import { useParagraphStore } from "@/stores/paragraphStore";

export type RecompileStrategy = "all" | "skip_edited" | "cancel";

interface RecompileProgress {
  current: number;
  total: number;
  paragraphId: string;
}

type ProgressCallback = (progress: RecompileProgress) => void;
type CompleteCallback = () => void;

let currentRecompile: { cancel: () => void } | null = null;

/**
 * Trigger recompilation of all eligible paragraphs.
 * Runs serially to maintain context coherence.
 */
export function startRecompile(
  editor: Editor,
  systemPrompt: string,
  strategy: RecompileStrategy,
  focusedParagraphId: string | null,
  onProgress: ProgressCallback,
  onComplete: CompleteCallback,
): () => void {
  // Cancel any ongoing recompile
  cancelRecompile();

  let cancelled = false;

  const cancel = () => {
    cancelled = true;
  };

  currentRecompile = { cancel };

  const run = async () => {
    const { doc } = editor.state;
    const paragraphs: Array<{
      pos: number;
      id: string;
      status: ParagraphStatus;
      text: string;
    }> = [];

    doc.forEach((node, pos) => {
      if (node.type.name === "compileParagraph") {
        paragraphs.push({
          pos,
          id: node.attrs.id as string,
          status: node.attrs.status as ParagraphStatus,
          text: node.textContent,
        });
      }
    });

    // Filter eligible paragraphs
    const eligible = paragraphs.filter((p) => {
      if (p.id === focusedParagraphId) return false;
      if (p.status === "draft") return false;
      if (!p.text.trim()) return false;
      if (strategy === "skip_edited" && p.status === "edited") return false;
      return true;
    });

    const total = eligible.length;

    for (let i = 0; i < eligible.length; i++) {
      if (cancelled) break;

      const para = eligible[i]!;
      onProgress({ current: i + 1, total, paragraphId: para.id });

      // Get context: compiled text of preceding paragraphs
      const contextTexts: string[] = [];
      let totalChars = 0;
      for (let j = i - 1; j >= 0 && contextTexts.length < 5; j--) {
        const prevPara = eligible[j]!;
        const prevText = prevPara.text;
        if (totalChars + prevText.length > 2000) break;
        totalChars += prevText.length;
        contextTexts.unshift(prevText);
      }

      // Get source from store
      const store = useParagraphStore.getState();
      const paraData = store.paragraphs[para.id];
      const source = paraData?.source || para.text;

      // Compile this paragraph serially (wait for completion)
      await new Promise<void>((resolve) => {
        if (cancelled) {
          resolve();
          return;
        }

        startCompile(
          para.id,
          source,
          systemPrompt,
          contextTexts,
          (token, done) => {
            if (done) {
              // Update ProseMirror
              const currentPos = para.pos;
              const nodeAtPos = editor.state.doc.nodeAt(currentPos);
              if (nodeAtPos) {
                const { tr } = editor.state;
                const from = currentPos + 1;
                const to = currentPos + nodeAtPos.nodeSize - 1;

                // Accumulate full text from store
                const compiled =
                  useParagraphStore.getState().paragraphs[para.id]?.compiled ||
                  token;

                tr.replaceWith(
                  from,
                  to,
                  editor.state.schema.text(compiled),
                );
                tr.setNodeMarkup(currentPos, undefined, {
                  ...nodeAtPos.attrs,
                  status: "compiled",
                });
                editor.view.dispatch(tr);
              }
              resolve();
            }
          },
          () => {
            // On error, continue to next paragraph
            resolve();
          },
        );
      });
    }

    onComplete();
    currentRecompile = null;
  };

  run();

  return cancel;
}

export function cancelRecompile(): void {
  if (currentRecompile) {
    currentRecompile.cancel();
    currentRecompile = null;
  }
}
