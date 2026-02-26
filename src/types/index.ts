// === Paragraph Types ===

export type ParagraphStatus =
  | "draft"
  | "compiling"
  | "compiled"
  | "edited"
  | "error";

export interface Instruction {
  command: string;
  timestamp: string;
}

export interface Alternative {
  style: string;
  text: string;
}

/** Runtime paragraph data stored in Zustand (heavy data, indexed by id) */
export interface ParagraphData {
  source: string;
  compiled: string;
  alternatives: Alternative[];
  instructions: Instruction[];
}

// === Document Types ===

export interface DocumentParagraph {
  id: string;
  source: string;
  compiled: string;
  alternatives: Alternative[];
  status: ParagraphStatus;
  instructions: Instruction[];
}

export interface YanshuDocument {
  version: number;
  title: string;
  system_prompt: string;
  created_at: string;
  updated_at: string;
  paragraphs: DocumentParagraph[];
}

// === ProseMirror Node Attrs (lightweight) ===

export interface CompileParagraphAttrs {
  id: string;
  status: ParagraphStatus;
}

// === Config Types ===

export interface ModelConfig {
  compile: string;
  alternatives: string;
  instruction: string;
}

export interface AIProvider {
  id: string;
  name: string;
  endpoint: string;
  api_key: string;
  models: ModelConfig;
}

export interface EditorConfig {
  auto_compile: boolean;
  default_styles: string[];
}

export interface ExportConfig {
  pdf_font: string;
  pdf_margin: string;
}

export interface AppConfig {
  ai: {
    providers: AIProvider[];
    active_provider: string;
  };
  editor: EditorConfig;
  export: ExportConfig;
}

// === AI Service Types ===

export interface CompileRequest {
  paragraph_id: string;
  source: string;
  system_prompt: string;
  context_paragraphs: string[];
}

export interface InstructionRequest {
  paragraph_id: string;
  current_text: string;
  instruction: string;
  system_prompt: string;
}

export interface AlternativesRequest {
  paragraph_id: string;
  current_text: string;
  system_prompt: string;
  styles: string[];
}

export interface StreamToken {
  paragraph_id: string;
  token: string;
  done: boolean;
}

export interface CompileError {
  paragraph_id: string;
  error_type: string;
  message: string;
}
