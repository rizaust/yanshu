import { Node, mergeAttributes } from "@tiptap/core";
import type { Editor as TipTapEditor } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { CompileParagraphView } from "./CompileParagraphView";
import { Plugin } from "@tiptap/pm/state";
import { TextSelection } from "@tiptap/pm/state";
import { Slice, Fragment } from "@tiptap/pm/model";
import { generateParagraphId, textWithBreaks } from "@/services/utils";

export interface CompileParagraphOptions {
  HTMLAttributes: Record<string, unknown>;
  onSplit?: (oldId: string, newId: string) => void;
  onMerge?: (removedId: string, intoId: string) => void;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    compileParagraph: {
      setCompileParagraph: () => ReturnType;
    };
  }
}

function checkTripleBreak(editor: TipTapEditor, options: CompileParagraphOptions): void {
  const { state } = editor;
  const { selection } = state;
  const { $from } = selection;

  // Find the compileParagraph containing the cursor
  let paragraphDepth = -1;
  for (let d = $from.depth; d >= 0; d--) {
    if ($from.node(d).type.name === "compileParagraph") {
      paragraphDepth = d;
      break;
    }
  }
  if (paragraphDepth < 0) return;

  const paragraphNode = $from.node(paragraphDepth);
  const paragraphStart = $from.start(paragraphDepth);

  // Collect children info
  const children: Array<{ type: string; offset: number; size: number }> = [];
  paragraphNode.forEach((child: { type: { name: string }; nodeSize: number }, offset: number) => {
    children.push({ type: child.type.name, offset, size: child.nodeSize });
  });

  // Count consecutive hardBreaks at the end
  let consecutiveBreaks = 0;
  for (let i = children.length - 1; i >= 0; i--) {
    if (children[i]!.type === "hardBreak") {
      consecutiveBreaks++;
    } else {
      break;
    }
  }

  if (consecutiveBreaks < 3) return;

  // Split: remove the 3 hardBreaks and create a new paragraph
  const firstBreakIndex = children.length - consecutiveBreaks;
  const firstBreakChild = children[firstBreakIndex]!;
  const splitAt = paragraphStart + firstBreakChild.offset;

  const newId = generateParagraphId();
  const oldId = paragraphNode.attrs.id as string;

  const { tr } = state;

  // Delete the three hardBreaks
  tr.delete(splitAt, paragraphStart + paragraphNode.content.size);

  // Insert a new empty compileParagraph after the current one
  const afterCurrent = $from.before(paragraphDepth) + paragraphNode.nodeSize;
  const mappedAfter = tr.mapping.map(afterCurrent);

  const newParagraph = state.schema.nodes.compileParagraph!.create(
    { id: newId, status: "draft" },
    null,
  );
  tr.insert(mappedAfter, newParagraph);

  // Reset current paragraph to draft if it was compiled/edited
  if (paragraphNode.attrs.status !== "draft") {
    tr.setNodeMarkup($from.before(paragraphDepth), undefined, {
      ...paragraphNode.attrs,
      status: "draft",
    });
  }

  // Move cursor to the new paragraph
  // mappedAfter is where we inserted the new node, so its content starts at mappedAfter + 1
  try {
    const cursorPos = mappedAfter + 1;
    if (cursorPos >= 0 && cursorPos <= tr.doc.content.size) {
      tr.setSelection(TextSelection.near(tr.doc.resolve(cursorPos)));
    }
  } catch {
    // Position may be stale after multiple transaction steps; skip cursor move
  }

  editor.view.dispatch(tr);

  // Notify store
  options.onSplit?.(oldId, newId);
}

export const CompileParagraph = Node.create<CompileParagraphOptions>({
  name: "compileParagraph",

  group: "block",

  content: "inline*",

  defining: true,

  addOptions() {
    return {
      HTMLAttributes: {},
      onSplit: undefined,
      onMerge: undefined,
    };
  },

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-id"),
        renderHTML: (attributes) => ({
          "data-id": attributes.id as string,
        }),
        // Ensure every node gets a unique id if none was provided
        keepOnSplit: false,
      },
      status: {
        default: "draft",
        parseHTML: (element) => element.getAttribute("data-status"),
        renderHTML: (attributes) => ({
          "data-status": attributes.status as string,
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: "div[data-type='compile-paragraph']" }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-type": "compile-paragraph",
      }),
      0, // content hole
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CompileParagraphView);
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        // Insert hardBreak (line break within paragraph)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const result = (this.editor as any).commands.setHardBreak();

        // Check for triple hardBreak after insertion
        const editor = this.editor;
        const options = this.options;
        setTimeout(() => checkTripleBreak(editor, options), 0);

        return result;
      },

      Backspace: () => {
        const { state } = this.editor;
        const { selection } = state;
        const { $from } = selection;

        // Only handle if cursor is at the very start of a compileParagraph
        if ($from.parentOffset !== 0) return false;

        const depth = $from.depth;
        const parentIndex = $from.index(depth - 1);

        // Can't merge if first paragraph
        if (parentIndex === 0) return false;

        // Get current and previous paragraph positions
        const currentPos = $from.before(depth);
        const prevResolved = state.doc.resolve(currentPos - 1);
        const prevPos = prevResolved.before(prevResolved.depth);

        const currentNode = state.doc.nodeAt(currentPos);
        const prevNode = state.doc.nodeAt(prevPos);

        if (
          !currentNode ||
          !prevNode ||
          currentNode.type.name !== "compileParagraph" ||
          prevNode.type.name !== "compileParagraph"
        )
          return false;

        const currentId = currentNode.attrs.id as string;
        const prevId = prevNode.attrs.id as string;

        // Merge: append current content to previous paragraph
        const { tr } = state;

        // Insert current content at end of previous paragraph
        const prevEnd = prevPos + prevNode.nodeSize - 1;
        const currentContent = currentNode.content;

        if (currentContent.size > 0) {
          tr.insert(prevEnd, currentContent);
        }

        // Delete the current (now empty or merged) paragraph
        const deleteFrom = currentPos;
        const deleteTo = currentPos + currentNode.nodeSize;
        tr.delete(tr.mapping.map(deleteFrom), tr.mapping.map(deleteTo));

        // Set merged paragraph to draft
        tr.setNodeMarkup(prevPos, undefined, {
          ...prevNode.attrs,
          status: "draft",
        });

        this.editor.view.dispatch(tr);

        // Notify store about merge
        this.options.onMerge?.(currentId, prevId);

        return true;
      },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handlePaste(view, event) {
            const text = event.clipboardData?.getData("text/plain");
            if (!text || !text.includes("\n")) return false;

            const { state } = view;
            const { schema } = state;
            const content = textWithBreaks(schema, text);
            const fragment =
              content instanceof Fragment
                ? content
                : Fragment.from(content);
            view.dispatch(
              state.tr.replaceSelection(new Slice(fragment, 0, 0)),
            );
            return true;
          },
        },
      }),
    ];
  },
});
