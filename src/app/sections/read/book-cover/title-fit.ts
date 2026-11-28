/**
 * How a cover title is set (Book Covers 2b): whole words only, three lines at most. The sizes are those of
 * the 196px cover; every cover scales them with its width, so one decision holds at any size.
 */
export type TitleFit = 'large' | 'medium' | 'small' | 'line';

const COLUMN = 166;
const SIZES = {large: 16, medium: 14, small: 12};
const ARTICLE = /^(?:(?:the|an?|le|la|les|une?|der|die|das|ein|eine|il|lo|gli|el|los|las)\s+|l['’])(?=\p{L})/iu;

/** The letter a cover without art carries: the title's first, after any article. */
export function titleInitial(title: string): string {
  const words = title.trim().replace(ARTICLE, '');
  return (/\p{L}|\p{N}/u.exec(words)?.[0] ?? '').toLocaleUpperCase();
}

/**
 * 16px, or 14px when that needs a third line or a word is wider than the column, then 12px for a word that
 * still does not fit, and one clipped line for a word no size holds. `widthAt` measures in the title face.
 */
export function titleFit(title: string, widthAt: (text: string, size: number) => number): TitleFit {
  // A title breaks only at spaces and after the hyphens it already has.
  const words = title.trim().split(/\s+|(?<=-)/).filter(Boolean);
  const fits = (size: number): boolean => words.every(word => widthAt(word, size) <= COLUMN);
  let lines = 1;
  let line = '';
  for (const word of words) {
    const next = line ? `${line}${line.endsWith('-') ? '' : ' '}${word}` : word;
    if (line && widthAt(next, SIZES.large) > COLUMN) {
      lines++;
      line = word;
    } else {
      line = next;
    }
  }
  if (lines <= 2 && fits(SIZES.large)) return 'large';
  if (fits(SIZES.medium)) return 'medium';
  return fits(SIZES.small) ? 'small' : 'line';
}
