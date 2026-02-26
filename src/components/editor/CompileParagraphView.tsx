import { NodeViewContent, NodeViewWrapper } from "@tiptap/react";
import type { NodeViewProps } from "@tiptap/react";
import { useState, useCallback, useRef, useEffect } from "react";
import type { ParagraphStatus } from "@/types";
import { useParagraphStore } from "@/stores/paragraphStore";
import { useDocumentStore } from "@/stores/documentStore";
import { useUIStore } from "@/stores/uiStore";
import { startCompile, cancelCompile } from "@/services/compileService";
import { HoverPanel } from "./HoverPanel";
import { InstructionInput } from "./InstructionInput";
import { startInstruction } from "@/services/compileService";
import { generateParagraphId } from "@/services/utils";

export function CompileParagraphView({
  node,
  updateAttributes,
  getPos,
  editor,
}: NodeViewProps) {
  // Ensure we always have a valid paragraphId.
  // If the node was created without an id (default: null), generate one and
  // persist it to the node attrs so it's stable across re-renders.
  const fallbackIdRef = useRef<string | null>(null);
  const rawId = node.attrs.id as string | null;
  if (rawId == null && fallbackIdRef.current == null) {
    fallbackIdRef.current = generateParagraphId();
    // Schedule attribute update so TipTap persists the id into the node
    const assignedId = fallbackIdRef.current;
    setTimeout(() => updateAttributes({ id: assignedId }), 0);
  }
  const paragraphId: string = rawId ?? fallbackIdRef.current ?? generateParagraphId();
  const status = node.attrs.status as ParagraphStatus;

  const [streamText, setStreamText] = useState("");
  const cancelRef = useRef<(() => void) | null>(null);

  // --- compiled → edited detection ---
  // Tracks the baseline content when status first becomes "compiled".
  // If content later changes without a programmatic flag, transition to "edited".
  const compiledBaselineRef = useRef<string | null>(null);
  const programmaticChangeRef = useRef(false);

  const setSource = useParagraphStore((s) => s.setSource);
  const setCompiled = useParagraphStore((s) => s.setCompiled);
  const clearAlternatives = useParagraphStore((s) => s.clearAlternatives);
  const setFocusedParagraphId = useUIStore((s) => s.setFocusedParagraphId);
  const setHoveredParagraphId = useUIStore((s) => s.setHoveredParagraphId);
  const focusedParagraphId = useUIStore((s) => s.focusedParagraphId);
  const hoveredParagraphId = useUIStore((s) => s.hoveredParagraphId);

  const isFocused = focusedParagraphId === paragraphId;
  const isHovered = hoveredParagraphId === paragraphId && !isFocused;

  /** Get the text content of this paragraph from the ContentHole */
  const getContentText = useCallback((): string => {
    const pos = getPos();
    if (pos === undefined) return "";
    const resolvedPos = editor.state.doc.resolve(pos + 1);
    const paragraphNode = resolvedPos.parent;
    return paragraphNode.textContent;
  }, [editor, getPos]);

  /** Get compiled texts of preceding paragraphs for context */
  const getContextParagraphs = useCallback((): string[] => {
    const context: string[] = [];
    const pos = getPos();
    if (pos === undefined) return context;

    let totalChars = 0;
    const maxChars = 2000;
    const maxParagraphs = 5;

    // Walk backwards through document nodes
    editor.state.doc.forEach((childNode, offset) => {
      if (offset >= pos) return; // stop at current paragraph
      if (childNode.type.name !== "compileParagraph") return;
      const childStatus = childNode.attrs.status as ParagraphStatus;
      if (childStatus === "compiled" || childStatus === "edited") {
        context.push(childNode.textContent);
      }
    });

    // Take last N paragraphs within char limit
    const result: string[] = [];
    for (let i = context.length - 1; i >= 0 && result.length < maxParagraphs; i--) {
      const text = context[i]!;
      if (totalChars + text.length > maxChars) break;
      totalChars += text.length;
      result.unshift(text);
    }

    return result;
  }, [editor, getPos]);

  /** Trigger compilation for this paragraph */
  const triggerCompile = useCallback(() => {
    const sourceText = getContentText();
    if (!sourceText.trim()) return;

    // Read latest systemPrompt from store (avoids stale closure in NodeView)
    const currentSystemPrompt = useDocumentStore.getState().systemPrompt;

    // Save source before compile
    setSource(paragraphId, sourceText);
    updateAttributes({ status: "compiling" });
    setStreamText("");

    let accumulated = "";

    const cancel = startCompile(
      paragraphId,
      sourceText,
      currentSystemPrompt,
      getContextParagraphs(),
      // onToken
      (token, done) => {
        accumulated += token;
        setStreamText(accumulated);

        if (done) {
          // Compile complete: update ContentHole via ProseMirror transaction
          const pos = getPos();
          if (pos === undefined) return;

          const { tr } = editor.state;
          const nodeAtPos = editor.state.doc.nodeAt(pos);
          if (!nodeAtPos) return;

          // Replace content: delete existing content, insert compiled text
          const from = pos + 1;
          const to = pos + nodeAtPos.nodeSize - 1;

          tr.replaceWith(from, to, editor.state.schema.text(accumulated));
          tr.setNodeMarkup(pos, undefined, {
            ...node.attrs,
            status: "compiled",
          });

          editor.view.dispatch(tr);

          // Update store reference copy
          setCompiled(paragraphId, accumulated);
          clearAlternatives(paragraphId);
          setStreamText("");
          cancelRef.current = null;
        }
      },
      // onError
      (error) => {
        console.error("Compile error:", error);
        updateAttributes({ status: "error" });
        setStreamText("");
        cancelRef.current = null;
      },
    );

    cancelRef.current = cancel;
  }, [
    paragraphId,
    getContentText,
    getContextParagraphs,
    setSource,
    setCompiled,
    clearAlternatives,
    updateAttributes,
    editor,
    getPos,
    node.attrs,
  ]);

  /** Handle cancel */
  const handleCancel = useCallback(() => {
    cancelCompile(paragraphId);
    updateAttributes({ status: "draft" });
    setStreamText("");
    cancelRef.current = null;
  }, [paragraphId, updateAttributes]);

  /** Handle retry after error */
  const handleRetry = useCallback(() => {
    updateAttributes({ status: "draft" });
    // Small delay then trigger compile
    setTimeout(() => triggerCompile(), 50);
  }, [updateAttributes, triggerCompile]);

  // Track focus state
  const handleFocus = useCallback(() => {
    setFocusedParagraphId(paragraphId);
  }, [paragraphId, setFocusedParagraphId]);

  const handleBlur = useCallback(() => {
    // Delay to allow focus to move to another element
    setTimeout(() => {
      const currentFocused = useUIStore.getState().focusedParagraphId;
      if (currentFocused === paragraphId) {
        const pos = getPos();
        if (pos !== undefined) {
          const nodeAtPos = editor.state.doc.nodeAt(pos);
          if (nodeAtPos) {
            // Check if the editor cursor is still inside this paragraph
            const nodeEnd = pos + nodeAtPos.nodeSize;
            const cursorPos = editor.state.selection.from;
            if (cursorPos > pos && cursorPos < nodeEnd) {
              return;
            }
            // Read CURRENT status from editor state (not stale closure)
            const liveStatus = nodeAtPos.attrs.status as ParagraphStatus;
            setFocusedParagraphId(null);
            if (liveStatus === "draft") {
              triggerCompile();
            }
            return;
          }
        }
        setFocusedParagraphId(null);
      }
    }, 100);
  }, [paragraphId, setFocusedParagraphId, triggerCompile, getPos, editor]);

  // Handle mouse hover
  const handleMouseEnter = useCallback(() => {
    if (!isFocused) {
      setHoveredParagraphId(paragraphId);
    }
  }, [paragraphId, isFocused, setHoveredParagraphId]);

  const handleMouseLeave = useCallback(() => {
    setHoveredParagraphId(null);
  }, [setHoveredParagraphId]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (cancelRef.current) {
        cancelRef.current();
      }
    };
  }, []);

  // Detect user edits on compiled text → transition to "edited"
  useEffect(() => {
    if (status === "compiled") {
      if (programmaticChangeRef.current) {
        // Programmatic change (compile completion, style switch) — update baseline
        programmaticChangeRef.current = false;
        compiledBaselineRef.current = node.textContent;
      } else if (compiledBaselineRef.current === null) {
        // First render at "compiled" status — record baseline
        compiledBaselineRef.current = node.textContent;
      } else if (node.textContent !== compiledBaselineRef.current) {
        // Check if this matches the store's compiled value — if so, it's a
        // programmatic update from recompile (which operates outside this component)
        const storeCompiled = useParagraphStore.getState().paragraphs[paragraphId]?.compiled;
        if (node.textContent === storeCompiled) {
          compiledBaselineRef.current = node.textContent;
        } else {
          // User manually edited the compiled text
          updateAttributes({ status: "edited" });
          compiledBaselineRef.current = null;
        }
      }
    } else {
      compiledBaselineRef.current = null;
      programmaticChangeRef.current = false;
    }
  }, [node.textContent, status, updateAttributes, paragraphId]);

  // Detect when cursor leaves this paragraph
  useEffect(() => {
    if (!editor) return;

    const handleSelectionUpdate = () => {
      const { state } = editor;
      const { selection } = state;
      const pos = getPos();
      if (pos === undefined) return;

      const nodeAtPos = state.doc.nodeAt(pos);
      if (!nodeAtPos) return;

      const nodeEnd = pos + nodeAtPos.nodeSize;
      const cursorPos = selection.from;

      const cursorInThisParagraph =
        cursorPos > pos && cursorPos < nodeEnd;

      if (cursorInThisParagraph) {
        if (focusedParagraphId !== paragraphId) {
          setFocusedParagraphId(paragraphId);
        }
      } else if (focusedParagraphId === paragraphId) {
        setFocusedParagraphId(null);
        // Read CURRENT status from editor state (not stale closure)
        const liveStatus = nodeAtPos.attrs.status as ParagraphStatus;
        if (liveStatus === "draft" && nodeAtPos.textContent.trim()) {
          triggerCompile();
        }
      }
    };

    editor.on("selectionUpdate", handleSelectionUpdate);
    return () => {
      editor.off("selectionUpdate", handleSelectionUpdate);
    };
  }, [
    editor,
    getPos,
    paragraphId,
    focusedParagraphId,
    setFocusedParagraphId,
    triggerCompile,
  ]);

  const statusStyles: Record<ParagraphStatus, string> = {
    draft: "bg-amber-50/50 border-l-amber-300",
    compiling: "bg-blue-50/50 border-l-blue-300",
    compiled: "bg-white border-l-green-300",
    edited: "bg-white border-l-purple-300",
    error: "bg-red-50/50 border-l-red-300",
  };

  return (
    <NodeViewWrapper data-status={status}>
      <div
        className={`relative my-2 border-l-2 pl-4 py-2 transition-colors ${statusStyles[status]}`}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
      >
      {/* ContentHole: ProseMirror-managed editable text */}
      <NodeViewContent
        className={`outline-none min-h-[1.5em] leading-relaxed ${
          status === "compiling" ? "opacity-0" : ""
        }`}
      />

      {/* Compile overlay - shown during compiling state */}
      {status === "compiling" && (
        <div className="absolute inset-0 pl-4 py-2 bg-white/95 z-10">
          <div className="leading-relaxed text-gray-700 whitespace-pre-wrap">
            {streamText}
            <span className="inline-block w-0.5 h-4 bg-blue-400 animate-pulse ml-0.5 align-middle" />
          </div>
          <button
            className="absolute top-1 right-1 text-gray-400 hover:text-gray-600 text-xs px-2 py-0.5 border rounded bg-white"
            onClick={handleCancel}
          >
            取消
          </button>
        </div>
      )}

      {/* Error indicator */}
      {status === "error" && (
        <div className="mt-1 text-xs text-red-500 flex items-center gap-2">
          <span>编译失败</span>
          <button
            className="text-red-400 hover:text-red-600 underline"
            onClick={handleRetry}
          >
            重试
          </button>
        </div>
      )}

      {/* Edited marker */}
      {status === "edited" && (
        <div className="absolute top-1 right-1 text-xs text-purple-400">
          已编辑
        </div>
      )}

      {/* Instruction input - only when focused */}
      {isFocused && (
        <InstructionInput
          paragraphId={paragraphId}
          onSubmit={(instruction) => {
            const currentText = getContentText();
            if (!currentText.trim()) return;

            const currentSystemPrompt = useDocumentStore.getState().systemPrompt;
            updateAttributes({ status: "compiling" });
            setStreamText("");
            let accumulated = "";

            const cancel = startInstruction(
              paragraphId,
              currentText,
              instruction,
              currentSystemPrompt,
              (token, done) => {
                accumulated += token;
                setStreamText(accumulated);
                if (done) {
                  const pos = getPos();
                  if (pos === undefined) return;
                  const { tr } = editor.state;
                  const nodeAtPos = editor.state.doc.nodeAt(pos);
                  if (!nodeAtPos) return;
                  const from = pos + 1;
                  const to = pos + nodeAtPos.nodeSize - 1;
                  tr.replaceWith(
                    from,
                    to,
                    editor.state.schema.text(accumulated),
                  );
                  tr.setNodeMarkup(pos, undefined, {
                    ...node.attrs,
                    status: "compiled",
                  });
                  editor.view.dispatch(tr);
                  setCompiled(paragraphId, accumulated);
                  clearAlternatives(paragraphId);
                  setStreamText("");
                  cancelRef.current = null;
                }
              },
              (error) => {
                console.error("Instruction error:", error);
                updateAttributes({ status: "error" });
                setStreamText("");
                cancelRef.current = null;
              },
            );
            cancelRef.current = cancel;
          }}
        />
      )}

      {/* Hover panel - only when hovered and not focused */}
      {isHovered &&
        (status === "compiled" || status === "edited") && (
          <HoverPanel
            paragraphId={paragraphId}
            status={status}
            currentText={node.textContent}
            onEditSource={() => {
              const pos = getPos();
              if (pos === undefined) return;
              // Replace ContentHole with source text and revert to draft
              const sourceText = useParagraphStore.getState().paragraphs[paragraphId]?.source;
              if (sourceText) {
                const nodeAtPos = editor.state.doc.nodeAt(pos);
                if (!nodeAtPos) return;
                const { tr } = editor.state;
                const from = pos + 1;
                const to = pos + nodeAtPos.nodeSize - 1;
                tr.replaceWith(from, to, editor.state.schema.text(sourceText));
                tr.setNodeMarkup(pos, undefined, {
                  ...node.attrs,
                  status: "draft",
                });
                editor.view.dispatch(tr);
              } else {
                updateAttributes({ status: "draft" });
              }
              // Clear hover, focus into paragraph
              setHoveredParagraphId(null);
              setTimeout(() => editor.commands.focus(pos + 1), 0);
            }}
            onStyleSelect={(text) => {
              const pos = getPos();
              if (pos === undefined) return;
              const nodeAtPos = editor.state.doc.nodeAt(pos);
              if (!nodeAtPos) return;
              programmaticChangeRef.current = true;
              const { tr } = editor.state;
              const from = pos + 1;
              const to = pos + nodeAtPos.nodeSize - 1;
              tr.replaceWith(from, to, editor.state.schema.text(text));
              editor.view.dispatch(tr);
              // Keep store in sync so compiled→edited detection works
              setCompiled(paragraphId, text);
            }}
          />
        )}
      </div>
    </NodeViewWrapper>
  );
}
