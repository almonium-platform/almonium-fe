/** A paragraph can span several screens. Check the word's own rectangle before recording it. */
export function visibleWords(block: Element, bounds: DOMRect, saved: Set<string>, seen: Set<string>, language: string) {
  const found = new Set<string>();
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const tokens = new Intl.Segmenter(language, {granularity: 'word'});
  const range = document.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || parent.closest('.companion-run,.companion-source,[data-side="secondary"],[hidden]')) continue;
    for (const token of tokens.segment(node.textContent ?? '')) {
      if (!token.isWordLike) continue;
      const entry = token.segment.toLowerCase();
      if (!saved.has(entry) || seen.has(entry) || found.has(entry)) continue;
      range.setStart(node, token.index);
      range.setEnd(node, token.index + token.segment.length);
      const rect = range.getBoundingClientRect();
      if (rect.width && rect.height && rect.top >= Math.max(0, bounds.top) && rect.bottom <= Math.min(innerHeight, bounds.bottom)
        && rect.left >= bounds.left && rect.right <= bounds.right) found.add(entry);
    }
  }
  return found;
}

/** One instance per open book. Match only visible text locally, never send the chapter to the history endpoint. */
export class ReadingExposures {
  private readonly visit = crypto.randomUUID();
  private readonly seen = new Set<string>();
  private timer?: ReturnType<typeof setTimeout>;

  stop(): void { clearTimeout(this.timer); }

  schedule(content: HTMLElement, wrapper: HTMLElement, saved: Set<string>, language: string,
           record: (entries: string[], visit: string) => void): void {
    this.stop();
    if (!saved.size) return;
    this.timer = setTimeout(() => {
      if (document.hidden || !content.isConnected) return;
      const bounds = wrapper.getBoundingClientRect();
      const entries: string[] = [];
      for (const block of content.querySelectorAll('p,li,blockquote,h1,h2,h3,h4,pre')) {
        const rect = block.getBoundingClientRect();
        if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) continue;
        for (const word of visibleWords(block, bounds, saved, this.seen, language)) {
          this.seen.add(word);
          entries.push(word);
        }
      }
      if (entries.length) record(entries, this.visit);
    }, 600);
  }
}
