import { invoke } from "@tauri-apps/api/core";
import type { YanshuDocument } from "@/types";

export interface FileEntry {
  name: string;
  path: string;
  is_dir: boolean;
  children: FileEntry[] | null;
}

export async function readDocument(path: string): Promise<YanshuDocument> {
  return invoke<YanshuDocument>("read_document", { path });
}

export async function saveDocument(
  path: string,
  document: YanshuDocument,
): Promise<void> {
  return invoke("save_document", { path, document });
}

export async function createDocument(path: string): Promise<YanshuDocument> {
  return invoke<YanshuDocument>("create_document", { path });
}

export async function scanDirectory(path: string): Promise<FileEntry[]> {
  return invoke<FileEntry[]>("scan_directory", { path });
}
