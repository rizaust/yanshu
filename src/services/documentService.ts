import type { Editor } from "@tiptap/core";
import type { YanshuDocument, ParagraphStatus, ParagraphData } from "@/types";
import { useParagraphStore } from "@/stores/paragraphStore";
import { useDocumentStore } from "@/stores/documentStore";
import { readDocument, saveDocument, createDocument } from "./fileService";
import { generateParagraphId } from "./utils";

/**
 * Load a .yanshu document into the editor and stores.
 */
export async function loadDocument(
  editor: Editor,
  filePath: string,
): Promise<void> {
  const doc = await readDocument(filePath);

  // Load into stores
  const paragraphStore = useParagraphStore.getState();
  const documentStore = useDocumentStore.getState();

  paragraphStore.clearAll();
  documentStore.setTitle(doc.title);
  documentStore.setSystemPrompt(doc.system_prompt);
  documentStore.setFilePath(filePath);
  documentStore.setDirty(false);

  const ids: string[] = [];
  const paragraphDataMap: Record<string, ParagraphData> = {};

  for (const p of doc.paragraphs) {
    ids.push(p.id);
    paragraphDataMap[p.id] = {
      source: p.source,
      compiled: p.compiled,
      alternatives: p.alternatives,
      instructions: p.instructions,
    };
  }

  paragraphStore.loadParagraphs(paragraphDataMap);
  documentStore.setParagraphIds(ids);

  // Build ProseMirror content
  const content = {
    type: "doc",
    content: doc.paragraphs.map((p) => ({
      type: "compileParagraph",
      attrs: { id: p.id, status: p.status },
      content:
        p.status === "draft" || p.status === "error"
          ? p.source
            ? [{ type: "text", text: p.source }]
            : []
          : p.compiled
            ? [{ type: "text", text: p.compiled }]
            : [],
    })),
  };

  editor.commands.setContent(content);
}

/**
 * Save the current document state to a .yanshu file.
 * Reads display text from ContentHole (ProseMirror), metadata from Zustand.
 */
export async function saveCurrentDocument(
  editor: Editor,
  filePath: string,
): Promise<void> {
  const paragraphStore = useParagraphStore.getState();
  const documentStore = useDocumentStore.getState();

  const paragraphs: YanshuDocument["paragraphs"] = [];

  editor.state.doc.forEach((node) => {
    if (node.type.name !== "compileParagraph") return;

    const id = node.attrs.id as string;
    const status = node.attrs.status as ParagraphStatus;
    const contentText = node.textContent;
    const storeData = paragraphStore.paragraphs[id];

    if (status === "draft" || status === "error") {
      paragraphs.push({
        id,
        source: contentText,
        compiled: "",
        alternatives: storeData?.alternatives ?? [],
        status: status === "error" ? "draft" : status,
        instructions: storeData?.instructions ?? [],
      });
    } else {
      paragraphs.push({
        id,
        source: storeData?.source ?? "",
        compiled: contentText, // ContentHole text is the truth
        alternatives: storeData?.alternatives ?? [],
        status,
        instructions: storeData?.instructions ?? [],
      });
    }
  });

  const doc: YanshuDocument = {
    version: 1,
    title: documentStore.title,
    system_prompt: documentStore.systemPrompt,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    paragraphs,
  };

  await saveDocument(filePath, doc);
  documentStore.setDirty(false);
}

/**
 * Create a new empty document.
 */
export async function createNewDocument(
  editor: Editor,
  filePath: string,
  title: string,
  systemPrompt: string,
): Promise<void> {
  await createDocument(filePath);

  const paragraphStore = useParagraphStore.getState();
  const documentStore = useDocumentStore.getState();

  paragraphStore.clearAll();

  const newId = generateParagraphId();
  paragraphStore.initParagraph(newId);

  documentStore.setTitle(title);
  documentStore.setSystemPrompt(systemPrompt);
  documentStore.setFilePath(filePath);
  documentStore.setParagraphIds([newId]);
  documentStore.setDirty(false);

  editor.commands.setContent({
    type: "doc",
    content: [
      {
        type: "compileParagraph",
        attrs: { id: newId, status: "draft" },
      },
    ],
  });
}
