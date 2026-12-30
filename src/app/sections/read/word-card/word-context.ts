export function sentenceAround(paragraph: string, hit: string): string {
  return wordContext(paragraph, hit).context;
}

export function wordContext(paragraph: string, hit: string, position?: number): {context: string; wordStart?: number} {
  const index = position ?? paragraph.toLowerCase().indexOf(hit.toLowerCase());
  if (index < 0) return {context: paragraph.slice(0, 500)};
  const boundary = /[.!?…]["”»']?\s/g;
  let start = 0;
  let end = paragraph.length;
  let match: RegExpExecArray | null;
  while ((match = boundary.exec(paragraph)) !== null) {
    const cut = match.index + match[0].length;
    if (cut <= index) start = cut;
    else if (match.index >= index + hit.length) {
      end = match.index + match[0].trimEnd().length;
      break;
    }
  }
  start = Math.max(start, Math.min(index - 200, end - 500));
  if (start > 0 && /[\uDC00-\uDFFF]/.test(paragraph[start])) start++;
  end = Math.min(end, start + 500);
  if (end < paragraph.length && /[\uDC00-\uDFFF]/.test(paragraph[end])) end--;
  const context = paragraph.slice(start, end).trim();
  const wordStart = position === undefined ? undefined : Array.from(paragraph.slice(start, index).trimStart()).length;
  return {context, wordStart};
}
