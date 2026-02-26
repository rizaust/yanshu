import type { Editor } from "@tiptap/core";
import type { ParagraphStatus } from "@/types";
import { startCompile } from "./compileService";
import { useParagraphStore } from "@/stores/paragraphStore";
import { textWithBreaks, nodeToText } from "./utils";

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
 * Find the current position of a paragraph node by its id.
 * Positions shift after each compile, so we must re-lookup every time.
 */
function findParagraphPos(
  editor: Editor,
  id: string,
): { pos: number; node: NonNullable<ReturnType<typeof editor.state.doc.nodeAt>> } | null {
  let result: { pos: number; node: NonNullable<ReturnType<typeof editor.state.doc.nodeAt>> } | null = null;
  editor.state.doc.forEach((node, pos) => {
    if (!result && node.type.name === "compileParagraph" && node.attrs.id === id) {
      result = { pos, node };
    }
  });
  return result;
}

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
  cancelRecompile();

  let cancelled = false;

  const cancel = () => {
    cancelled = true;
  };

  currentRecompile = { cancel };

  const run = async () => {
    // Collect paragraph IDs and statuses
    const paragraphs: Array<{
      id: string;
      status: ParagraphStatus;
    }> = [];

    editor.state.doc.forEach((node) => {
      if (node.type.name === "compileParagraph") {
        paragraphs.push({
          id: node.attrs.id as string,
          status: node.attrs.status as ParagraphStatus,
        });
      }
    });

    // Filter eligible paragraphs
    const eligible = paragraphs.filter((p) => {
      if (!p.id) return false;
      if (p.id === focusedParagraphId) return false;
      if (strategy === "skip_edited" && p.status === "edited") return false;
      return true;
    });

    const total = eligible.length;
    if (total === 0) {
      onComplete();
      currentRecompile = null;
      return;
    }

    for (let i = 0; i < eligible.length; i++) {
      if (cancelled) break;

      const para = eligible[i]!;
      onProgress({ current: i + 1, total, paragraphId: para.id });

      // Re-lookup the current position (may have shifted)
      const found = findParagraphPos(editor, para.id);
      if (!found) continue;

      const nodeText = nodeToText(found.node);
      if (!nodeText.trim()) continue;

      // Get source from store; for draft paragraphs, source is the ContentHole text
      const store = useParagraphStore.getState();
      const paraData = store.paragraphs[para.id];
      const currentStatus = found.node.attrs.status as ParagraphStatus;
      const source =
        currentStatus === "draft" || currentStatus === "error"
          ? nodeText
          : paraData?.source || nodeText;

      // Save source to store before compile
      useParagraphStore.getState().setSource(para.id, source);

      // Get context: compiled text of preceding paragraphs
      const contextTexts: string[] = [];
      let totalChars = 0;
      // Walk all paragraphs before this one
      editor.state.doc.forEach((childNode, _offset) => {
        if (childNode.type.name !== "compileParagraph") return;
        const childId = childNode.attrs.id as string;
        if (childId === para.id) return; // stop at current
        // Only include already-processed paragraphs
        const childIdx = eligible.findIndex((e) => e.id === childId);
        if (childIdx >= 0 && childIdx < i) {
          const childStatus = childNode.attrs.status as ParagraphStatus;
          if (childStatus === "compiled" || childStatus === "edited") {
            const text = nodeToText(childNode);
            if (totalChars + text.length <= 2000 && contextTexts.length < 5) {
              contextTexts.push(text);
              totalChars += text.length;
            }
          }
        }
      });

      // Compile serially — wait for completion
      await new Promise<void>((resolve) => {
        if (cancelled) {
          resolve();
          return;
        }

        let accumulated = "";

        startCompile(
          para.id,
          source,
          systemPrompt,
          contextTexts,
          (token, done) => {
            accumulated += token;

            if (done) {
              // Re-lookup position (it may have shifted)
              const current = findParagraphPos(editor, para.id);
              if (current) {
                const { tr } = editor.state;
                const from = current.pos + 1;
                const to = current.pos + current.node.nodeSize - 1;

                tr.replaceWith(
                  from,
                  to,
                  textWithBreaks(editor.state.schema, accumulated),
                );
                tr.setNodeMarkup(current.pos, undefined, {
                  ...current.node.attrs,
                  status: "compiled",
                });
                editor.view.dispatch(tr);

                // Update store
                useParagraphStore
                  .getState()
                  .setCompiled(para.id, accumulated);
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
