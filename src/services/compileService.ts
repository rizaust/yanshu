import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import type { StreamToken, CompileError, Alternative } from "@/types";

type TokenCallback = (token: string, done: boolean) => void;
type ErrorCallback = (error: CompileError) => void;

const activeRequests = new Map<string, { cancel: () => void }>();

/**
 * Start a compile request for a paragraph.
 * Tokens are delivered via Tauri events; this function sets up listeners.
 * Returns a cancel function.
 */
export function startCompile(
  paragraphId: string,
  source: string,
  systemPrompt: string,
  contextParagraphs: string[],
  onToken: TokenCallback,
  onError: ErrorCallback,
): () => void {
  // Guard: never invoke Tauri commands with a null/empty paragraphId
  if (!paragraphId) {
    onError({
      paragraph_id: paragraphId ?? "unknown",
      error_type: "invalid_id",
      message: "Cannot compile: paragraphId is null or empty",
    });
    return () => {};
  }

  // Cancel any existing request for this paragraph
  cancelCompile(paragraphId);

  let cancelled = false;

  const setup = async () => {
    const unlistenToken = await listen<StreamToken>(
      `compile-token-${paragraphId}`,
      (event) => {
        if (cancelled) return;
        onToken(event.payload.token, event.payload.done);
      },
    );

    const unlistenError = await listen<CompileError>(
      `compile-error-${paragraphId}`,
      (event) => {
        if (cancelled) return;
        onError(event.payload);
        cleanup();
      },
    );

    const cleanup = () => {
      unlistenToken();
      unlistenError();
      activeRequests.delete(paragraphId);
    };

    activeRequests.set(paragraphId, {
      cancel: () => {
        cancelled = true;
        cleanup();
        // Tell Rust to abort the request
        invoke("cancel_compile", { paragraphId }).catch(() => {});
      },
    });

    // Start the actual compilation in Rust
    try {
      await invoke("compile_paragraph", {
        paragraphId,
        source,
        systemPrompt,
        contextParagraphs,
      });
    } catch (e) {
      if (!cancelled) {
        onError({
          paragraph_id: paragraphId,
          error_type: "invoke_error",
          message: String(e),
        });
        cleanup();
      }
    }
  };

  setup();

  return () => cancelCompile(paragraphId);
}

export function cancelCompile(paragraphId: string): void {
  const req = activeRequests.get(paragraphId);
  if (req) {
    req.cancel();
  }
}

/**
 * Start an instruction modification request.
 */
export function startInstruction(
  paragraphId: string,
  currentText: string,
  instruction: string,
  systemPrompt: string,
  onToken: TokenCallback,
  onError: ErrorCallback,
): () => void {
  // Guard: never invoke Tauri commands with a null/empty paragraphId
  if (!paragraphId) {
    onError({
      paragraph_id: paragraphId ?? "unknown",
      error_type: "invalid_id",
      message: "Cannot run instruction: paragraphId is null or empty",
    });
    return () => {};
  }

  cancelCompile(paragraphId);

  let cancelled = false;

  const setup = async () => {
    const unlistenToken = await listen<StreamToken>(
      `compile-token-${paragraphId}`,
      (event) => {
        if (cancelled) return;
        onToken(event.payload.token, event.payload.done);
      },
    );

    const unlistenError = await listen<CompileError>(
      `compile-error-${paragraphId}`,
      (event) => {
        if (cancelled) return;
        onError(event.payload);
        cleanup();
      },
    );

    const cleanup = () => {
      unlistenToken();
      unlistenError();
      activeRequests.delete(paragraphId);
    };

    activeRequests.set(paragraphId, {
      cancel: () => {
        cancelled = true;
        cleanup();
        invoke("cancel_compile", { paragraphId }).catch(() => {});
      },
    });

    try {
      await invoke("instruction_modify", {
        paragraphId,
        currentText,
        instruction,
        systemPrompt,
      });
    } catch (e) {
      if (!cancelled) {
        onError({
          paragraph_id: paragraphId,
          error_type: "invoke_error",
          message: String(e),
        });
        cleanup();
      }
    }
  };

  setup();

  return () => cancelCompile(paragraphId);
}

/**
 * Generate style alternatives for a compiled paragraph.
 */
export async function generateAlternatives(
  paragraphId: string,
  currentText: string,
  systemPrompt: string,
  styles: string[],
): Promise<Alternative[]> {
  const raw: string = await invoke("generate_alternatives", {
    paragraphId,
    currentText,
    systemPrompt,
    styles,
  });

  try {
    // Strip markdown code fences if present
    const cleaned = raw.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/,  "");
    const parsed = JSON.parse(cleaned) as Alternative[];
    return parsed;
  } catch {
    console.error("Failed to parse alternatives JSON:", raw);
    return [];
  }
}
