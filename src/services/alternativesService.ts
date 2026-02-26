import { invoke } from "@tauri-apps/api/core";
import type { Alternative } from "@/types";

export async function generateAlternatives(
  paragraphId: string,
  currentText: string,
  systemPrompt: string,
  styles: string[],
): Promise<Alternative[]> {
  const jsonStr = await invoke<string>("generate_alternatives", {
    paragraphId,
    currentText,
    systemPrompt,
    styles,
  });

  // Parse the JSON response - extract array from potential markdown code blocks
  let cleaned = jsonStr.trim();
  if (cleaned.startsWith("```")) {
    const firstNewline = cleaned.indexOf("\n");
    const lastBacktick = cleaned.lastIndexOf("```");
    if (firstNewline !== -1 && lastBacktick > firstNewline) {
      cleaned = cleaned.substring(firstNewline + 1, lastBacktick).trim();
    }
  }

  const parsed: Alternative[] = JSON.parse(cleaned);
  return parsed;
}
