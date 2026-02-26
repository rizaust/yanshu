import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import type { StreamToken, CompileError } from "@/types";
import { useConfigStore } from "@/stores/configStore";

type TokenCallback = (token: string, done: boolean) => void;
type ErrorCallback = (error: CompileError) => void;

const activeRequests = new Map<string, { cancel: () => void }>();

function getAIConfig(modelType: "compile" | "instruction") {
  const provider = useConfigStore.getState().getActiveProvider();
  return {
    endpoint: provider?.endpoint ?? "",
    apiKey: provider?.api_key ?? "",
    model: provider?.models[modelType] ?? "",
  };
}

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
      const ai = getAIConfig("compile");
      await invoke("compile_paragraph", {
        paragraphId,
        source,
        systemPrompt,
        contextParagraphs,
        endpoint: ai.endpoint,
        apiKey: ai.apiKey,
        model: ai.model,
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
      const ai = getAIConfig("instruction");
      await invoke("instruction_modify", {
        paragraphId,
        currentText,
        instruction,
        systemPrompt,
        endpoint: ai.endpoint,
        apiKey: ai.apiKey,
        model: ai.model,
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

