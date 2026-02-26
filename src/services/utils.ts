import { Fragment, type Schema, type Node as PmNode } from "@tiptap/pm/model";

let counter = 0;

export function generateParagraphId(): string {
  counter++;
  return `p_${Date.now().toString(36)}${counter.toString(36)}`;
}

/**
 * Convert a string containing \n into ProseMirror nodes (text + hardBreak).
 * ProseMirror collapses \n in text nodes, so line breaks must be represented
 * as hardBreak nodes.
 */
export function textWithBreaks(schema: Schema, text: string): PmNode | Fragment {
  if (!text) return Fragment.empty;
  if (!text.includes("\n")) return schema.text(text);

  const hardBreakType = schema.nodes.hardBreak;
  if (!hardBreakType) return schema.text(text);

  const parts = text.split("\n");
  const nodes: PmNode[] = [];

  parts.forEach((part, i) => {
    if (part) {
      nodes.push(schema.text(part));
    }
    if (i < parts.length - 1) {
      nodes.push(hardBreakType.create());
    }
  });

  return Fragment.from(nodes);
}

/**
 * Read text from a ProseMirror node, converting hardBreak nodes to \n.
 * Unlike node.textContent which silently drops hardBreak nodes.
 */
export function nodeToText(pmNode: PmNode): string {
  let result = "";
  pmNode.content.forEach((child) => {
    if (child.isText) {
      result += child.text;
    } else if (child.type.name === "hardBreak") {
      result += "\n";
    }
  });
  return result;
}

/**
 * Convert a string with \n into ProseMirror JSON content array
 * (for use with editor.commands.setContent).
 */
export function textToContentJson(
  text: string,
): Array<{ type: string; text?: string }> {
  if (!text) return [];
  if (!text.includes("\n")) return [{ type: "text", text }];

  const parts = text.split("\n");
  const nodes: Array<{ type: string; text?: string }> = [];

  parts.forEach((part, i) => {
    if (part) {
      nodes.push({ type: "text", text: part });
    }
    if (i < parts.length - 1) {
      nodes.push({ type: "hardBreak" });
    }
  });

  return nodes;
}
