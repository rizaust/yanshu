let counter = 0;

export function generateParagraphId(): string {
  counter++;
  return `p_${Date.now().toString(36)}${counter.toString(36)}`;
}
