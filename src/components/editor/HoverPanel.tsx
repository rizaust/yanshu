import { useState } from "react";
import type { ParagraphStatus } from "@/types";
import { useParagraphStore } from "@/stores/paragraphStore";

interface HoverPanelProps {
  paragraphId: string;
  status: ParagraphStatus;
  onEditSource: () => void;
}

export function HoverPanel({
  paragraphId,
  status,
  onEditSource,
}: HoverPanelProps) {
  const paragraphData = useParagraphStore(
    (s) => s.paragraphs[paragraphId],
  );
  const [showRecompileConfirm, setShowRecompileConfirm] = useState(false);

  if (!paragraphData) return null;
  if (status !== "compiled" && status !== "edited") return null;

  const { source, instructions } = paragraphData;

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
