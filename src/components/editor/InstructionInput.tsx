import { useState, useCallback, useRef } from "react";
import { useParagraphStore } from "@/stores/paragraphStore";

interface InstructionInputProps {
  paragraphId: string;
  onSubmit: (instruction: string) => void;
}

export function InstructionInput({
  paragraphId,
  onSubmit,
}: InstructionInputProps) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const addInstruction = useParagraphStore((s) => s.addInstruction);

  const handleSubmit = useCallback(() => {
    const trimmed = value.trim();
    if (!trimmed) return;

    // Record instruction in store
    addInstruction(paragraphId, {
      command: trimmed,
      timestamp: new Date().toISOString(),
    });

    // Trigger instruction-based recompile
    onSubmit(trimmed);
    setValue("");
  }, [value, paragraphId, addInstruction, onSubmit]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        handleSubmit();
      }
    },
    [handleSubmit],
  );

  return (
    <div className="mt-2 flex items-center gap-2">
      <span className="text-xs text-gray-400 shrink-0">指令</span>
      <input
        ref={inputRef}
        type="text"
        className="flex-1 text-sm border border-gray-200 rounded px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-blue-200 focus:border-blue-300"
        placeholder="用自然语言描述修改..."
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={handleKeyDown}
        onMouseDown={(e) => e.stopPropagation()}
      />
      <button
        className="text-xs text-gray-400 hover:text-blue-500 px-2 py-1"
        onClick={handleSubmit}
      >
        ⏎
      </button>
    </div>
  );
}
