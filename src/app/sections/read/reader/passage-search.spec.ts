import {PASSAGE_HIGHLIGHT, PASSAGE_MAX_LENGTH, clearPassageHighlight, findPassage, highlightPassage, readPassage} from './passage-search';

describe('passage search', () => {
  function chapter(html: string): HTMLElement {
    const root = document.createElement('div');
    root.innerHTML = html;
    return root;
  }

  it('finds a sentence in the chapter text and ranges exactly over it', () => {
    const root = chapter('<section class="chapter"><p>It was late. We lay on the bank for some time without speaking. Then we rose.</p></section>');
    const range = findPassage(root, 'We lay on the bank for some time without speaking.');
    expect(range?.toString()).toBe('We lay on the bank for some time without speaking.');
    expect(range?.startContainer.parentElement?.tagName).toBe('P');
  });

  it('reads every stretch of whitespace as one space, in the chapter and in the sentence', () => {
    const root = chapter('<p>He walked\n   over the\u00a0grassy   hill.</p>');
    expect(findPassage(root, '  walked over  the grassy\thill. ')?.toString()).toBe('walked\n   over the\u00a0grassy   hill.');
  });

  it('finds a sentence that runs through inline marks', () => {
    const root = chapter('<p>Mr. Kirwin is <span class="almonium-gloss">a magistrate</span>; and <em>you</em> are not.</p>');
    const range = findPassage(root, 'Kirwin is a magistrate; and you are not.');
    expect(range?.toString()).toBe('Kirwin is a magistrate; and you are not.');
    expect(range?.endContainer.textContent).toBe(' are not.');
  });

  it('does not join the last word of a paragraph to the first of the next', () => {
    const root = chapter('<p>And so he came to stay at the inn.</p><p>Mrs. Hall lit the fire.</p>');
    expect(findPassage(root, 'inn.Mrs.')).toBeNull();
    expect(findPassage(root, 'at the inn. Mrs. Hall lit')?.toString()).toBe('at the inn.Mrs. Hall lit');
  });

  it('takes the first of two occurrences', () => {
    const root = chapter('<p>No. He said no.</p><p>No. He said no.</p>');
    expect(findPassage(root, 'He said no.')?.startContainer).toBe(root.querySelector('p')!.firstChild!);
  });

  it('answers null for a sentence the chapter does not hold, and for an empty one', () => {
    const root = chapter('<p>It was on a dreary night of November.</p>');
    expect(findPassage(root, 'Clerval placed the letter in my hands.')).toBeNull();
    expect(findPassage(root, '   ')).toBeNull();
    expect(findPassage(chapter(''), 'anything')).toBeNull();
  });

  it('counts letters outside the basic plane without losing its place', () => {
    const root = chapter('<p>𝒜 fine day. The 𝒷ank was green.</p>');
    expect(findPassage(root, 'The 𝒷ank was green.')?.toString()).toBe('The 𝒷ank was green.');
  });

  it('reads the address parameter: trimmed, cut to its length by whole letters, null when empty', () => {
    expect(readPassage('  We lay   on the bank. ')).toBe('We lay on the bank.');
    expect(readPassage(null)).toBeNull();
    expect(readPassage('  ')).toBeNull();
    const long = readPassage('𝒷'.repeat(PASSAGE_MAX_LENGTH + 5))!;
    expect(Array.from(long).length).toBe(PASSAGE_MAX_LENGTH);
    expect(long.endsWith('𝒷')).toBeTrue();
  });

  it('paints the passage under one name and takes the paint away again', () => {
    const root = chapter('<p>We lay on the bank.</p>');
    document.body.appendChild(root);
    try {
      highlightPassage(findPassage(root, 'on the bank')!);
      const painted = Array.from(CSS.highlights.get(PASSAGE_HIGHLIGHT) ?? []) as Range[];
      expect(painted.map(range => range.toString())).toEqual(['on the bank']);
      clearPassageHighlight();
      expect(CSS.highlights.has(PASSAGE_HIGHLIGHT)).toBeFalse();
    } finally {
      clearPassageHighlight();
      root.remove();
    }
  });
});
