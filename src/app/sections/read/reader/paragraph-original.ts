import {sanitizeBookHtml} from './book-html-sanitizer';

/** Keep the adapted nodes intact so notes, word marks and companion segments return with the text. */
export class ParagraphOriginal {
  private readonly adapted = new WeakMap<HTMLElement, Node[]>();
  private first?: Element | null;
  private source?: string;
  private originals = new Map<string, HTMLElement>();

  decorate(content: HTMLElement, code: string): void {
    if (this.first === content.firstElementChild) return;
    this.first = content.firstElementChild;
    for (const block of content.querySelectorAll<HTMLElement>('p[data-group], blockquote[data-group]')) {
      if (block.querySelector('.paragraph-level')) continue;
      const button = document.createElement('button');
      button.className = 'paragraph-level';
      button.type = 'button';
      this.label(button, code, false);
      block.append(button);
    }
  }

  private label(button: HTMLElement, code: string, showing: boolean): void {
    button.dataset['code'] = code;
    button.title = showing ? $localize`Show adapted paragraph` : $localize`Show original paragraph`;
    button.setAttribute('aria-label', button.title);
  }

  restore(block: HTMLElement, code: string): boolean {
    const nodes = this.adapted.get(block);
    if (!nodes) return false;
    this.adapted.delete(block);
    this.replace(block, nodes, code, false);
    return true;
  }

  show(block: HTMLElement, html: string, code: string): boolean {
    if (this.source !== html) {
      this.source = html;
      const doc = new DOMParser().parseFromString(sanitizeBookHtml(html), 'text/html');
      this.originals.clear();
      for (const p of doc.querySelectorAll<HTMLElement>('p[data-group], blockquote[data-group]')) {
        this.originals.set(p.dataset['group']!, p);
      }
    }
    const original = this.originals.get(block.dataset['group']!);
    if (!original || !block.isConnected) return false;
    this.adapted.set(block, Array.from(block.childNodes).filter(node => node !== block.querySelector('.paragraph-level')));
    this.replace(block, Array.from(original.childNodes, node => node.cloneNode(true)), code, true);
    return true;
  }

  private replace(block: HTMLElement, nodes: Node[], code: string, showing: boolean): void {
    const button = block.querySelector<HTMLButtonElement>('.paragraph-level')!;
    const focused = button === document.activeElement;
    const wrapper = block.closest('.reader-content-wrapper');
    const before = block.getBoundingClientRect();
    const line = wrapper ? wrapper.getBoundingClientRect().top + wrapper.clientHeight / 3 : 0;
    block.replaceChildren(...nodes, button);
    block.classList.toggle('showing-original', showing);
    this.label(button, code, showing);
    if (focused) button.focus({preventScroll: true});
    if (wrapper && before.top < line && before.height > 0) {
      const after = block.getBoundingClientRect();
      const fraction = Math.min(1, (line - before.top) / before.height);
      wrapper.scrollTop += after.top - before.top + fraction * (after.height - before.height);
    }
  }
}
