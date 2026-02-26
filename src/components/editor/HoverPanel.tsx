import { useState, useEffect, useRef } from "react";
import type { ParagraphStatus, Alternative } from "@/types";
import { useParagraphStore } from "@/stores/paragraphStore";
import { useDocumentStore } from "@/stores/documentStore";
import { useConfigStore } from "@/stores/configStore";
import { generateAlternatives } from "@/services/compileService";

interface HoverPanelProps {
  paragraphId: string;
  status: ParagraphStatus;
  currentText: string;
  onEditSource: () => void;
  onStyleSelect: (text: string) => void;
}

export function HoverPanel({
  paragraphId,
  status,
  currentText,
  onEditSource,
  onStyleSelect,
}: HoverPanelProps) {
  const paragraphData = useParagraphStore(
    (s) => s.paragraphs[paragraphId],
  );
  const setAlternatives = useParagraphStore((s) => s.setAlternatives);
  const [loadingAlts, setLoadingAlts] = useState(false);
  const [showRecompileConfirm, setShowRecompileConfirm] = useState(false);
  const fetchedForTextRef = useRef<string | null>(null);

  // Auto-generate style alternatives when panel opens
  useEffect(() => {
    if (!paragraphData) return;
    // Only fetch if we haven't already fetched for this exact text
    if (paragraphData.alternatives.length > 0 && fetchedForTextRef.current === currentText) return;
    if (fetchedForTextRef.current === currentText) return;
    if (!currentText.trim()) return;

    fetchedForTextRef.current = currentText;
    setLoadingAlts(true);

    const systemPrompt = useDocumentStore.getState().systemPrompt;
    const styles = useConfigStore.getState().config.editor.default_styles;

    generateAlternatives(paragraphId, currentText, systemPrompt, styles)
      .then((alts) => {
        useParagraphStore.getState().setAlternatives(paragraphId, alts);
      })
      .catch((err) => {
        console.error("Failed to generate alternatives:", err);
      })
      .finally(() => {
        setLoadingAlts(false);
      });
  }, [paragraphId, currentText, paragraphData, setAlternatives]);

  if (!paragraphData) return null;
  if (status !== "compiled" && status !== "edited") return null;

  const { source, alternatives, instructions } = paragraphData;

  return (
    <div
      className="absolute left-0 right-0 top-full bg-white border border-gray-200 rounded-lg shadow-lg p-4 z-20"
      onMouseDown={(e) => {
        e.stopPropagation();
        // Prevent focus from moving to the wrapper div, which would
        // set isFocused=true, unmount the HoverPanel, and cause click-through
        e.preventDefault();
      }}
    >
      {/* Source text section */}
      <div className="mb-3">
        <div className="text-xs text-gray-500 mb-1 flex items-center justify-between">
          <span>原文</span>
          <button
            className="text-blue-500 hover:text-blue-700 text-xs"
            onClick={() => {
              if (status === "edited") {
                setShowRecompileConfirm(true);
              } else {
                onEditSource();
              }
            }}
          >
            编辑原文
          </button>
        </div>
        <div className="bg-gray-50 rounded p-2 text-sm text-gray-700 whitespace-pre-wrap">
          {source || <span className="text-gray-400 italic">无原文</span>}
        </div>
      </div>

      {/* Recompile confirmation */}
      {showRecompileConfirm && (
        <div className="mb-3 bg-amber-50 border border-amber-200 rounded p-3 text-sm">
          <p className="text-amber-800 mb-2">
            你手动修改过这段的编译结果。重新编译将覆盖你的修改。
          </p>
          <div className="flex gap-2">
            <button
              className="px-3 py-1 bg-amber-500 text-white rounded text-xs hover:bg-amber-600"
              onClick={() => {
                setShowRecompileConfirm(false);
                onEditSource();
              }}
            >
              重新编译
            </button>
            <button
              className="px-3 py-1 bg-white border border-gray-300 rounded text-xs hover:bg-gray-50"
              onClick={() => setShowRecompileConfirm(false)}
            >
              取消
            </button>
          </div>
        </div>
      )}

      {/* Style alternatives */}
      <div className="mb-3">
        <div className="text-xs text-gray-500 mb-1">风格</div>
        <div className="flex gap-2 flex-wrap">
          {loadingAlts ? (
            <span className="text-xs text-gray-400 animate-pulse">
              生成中...
            </span>
          ) : alternatives.length > 0 ? (
            alternatives.map((alt: Alternative) => (
              <button
                key={alt.style}
                className="px-3 py-1 text-xs border border-gray-200 rounded-full hover:bg-blue-50 hover:border-blue-300 transition-colors"
                onClick={() => onStyleSelect(alt.text)}
              >
                {alt.style}
              </button>
            ))
          ) : (
            <span className="text-xs text-gray-400">
              打开时自动生成风格选项
            </span>
          )}
        </div>
      </div>

      {/* Instruction history */}
      {instructions.length > 0 && (
        <div>
          <div className="text-xs text-gray-500 mb-1">指令历史</div>
          <div className="space-y-1">
            {instructions.map((inst, i) => (
              <div
                key={i}
                className="text-xs text-gray-600 bg-gray-50 rounded px-2 py-1"
              >
                {inst.command}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
