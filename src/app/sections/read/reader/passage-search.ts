/** A visit that names a sentence to look at carries no more of it than this (`?passage=`). */
export const PASSAGE_MAX_LENGTH = 300;

/** The name the passage being looked at is painted under (`::highlight(reader-passage)` in `reader-text.less`). */
export const PASSAGE_HIGHLIGHT = 'reader-passage';

/** Elements that end a line of text: words on either side of one are not one run, though no space stands between them. */
const BLOCKS = 'p, div, li, blockquote, section, h1, h2, h3, h4, h5, h6, pre';

/** What `?passage=` holds, or null when it names nothing to find. */
export function readPassage(value: string | null): string | null {
  // Cut by code points, so that the cut never leaves half a letter at the end.
  const passage = Array.from(value?.replace(/\s+/g, ' ').trim() ?? '').slice(0, PASSAGE_MAX_LENGTH).join('').trim();
  return passage || null;
}

/**
 * Finds a sentence in the rendered chapter, which has no paragraph ids to go by: the chapter's text is read as one
 * run with every stretch of whitespace as one space, and the sentence is looked for in that. Returns the range of
 * its first occurrence, across whatever inline marks it runs through, or null when the chapter does not hold it.
 */
export function findPassage(root: Element, passage: string): Range | null {
  const wanted = passage.replace(/\s+/g, ' ').trim();
  if (!wanted) return null;
  // The chapter's text with whitespace folded, and for each character of it the text node and offset it came from.
  const text: string[] = [];
  const nodes: Text[] = [];
  const offsets: number[] = [];
  const add = (character: string, node: Text, offset: number) => {
    text.push(character);
    nodes.push(node);
    offsets.push(offset);
  };
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let block: Element | null = null;
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const nodeBlock = node.parentElement?.closest(BLOCKS) ?? null;
    if (nodeBlock !== block && text.length && text[text.length - 1] !== ' ') add(' ', node, 0);
    block = nodeBlock;
    const data = node.data;
    for (let offset = 0; offset < data.length; offset++) {
      if (!/\s/.test(data[offset])) add(data[offset], node, offset);
      else if (text.length && text[text.length - 1] !== ' ') add(' ', node, offset);
    }
  }
  const start = text.join('').indexOf(wanted);
  if (start < 0) return null;
  // The sentence neither starts nor ends on a space, so both ends are real characters of a text node.
  const end = start + wanted.length - 1;
  const range = root.ownerDocument.createRange();
  range.setStart(nodes[start], offsets[start]);
  range.setEnd(nodes[end], offsets[end] + 1);
  return range;
}

/** Paints the passage, without touching the chapter's markup; a browser without custom highlights paints nothing. */
export function highlightPassage(range: Range): void {
  if (typeof Highlight === 'undefined' || !CSS.highlights) return;
  CSS.highlights.set(PASSAGE_HIGHLIGHT, new Highlight(range));
}

export function clearPassageHighlight(): void {
  if (typeof CSS !== 'undefined' && CSS.highlights) CSS.highlights.delete(PASSAGE_HIGHLIGHT);
}
