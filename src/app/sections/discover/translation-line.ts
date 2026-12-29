/** Letters of the Arabic script (Arabic, Persian): a translation in them reads from right to left. */
const ARABIC_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFC]/;

/**
 * A sense's translations on one line, the most usual first, with the comma their script writes: Arabic and Persian
 * list with ، and a Latin comma between two of their words lands on the wrong side of the gap.
 * The element that shows the line carries dir="auto", so a browser lays it out by its own letters.
 */
export function translationLine(translations: readonly string[]): string {
  return translations.join(translations.some(text => ARABIC_SCRIPT.test(text)) ? '، ' : ', ');
}

/**
 * Arabic or Persian text set inside a left-to-right line, kept in its own direction: without the marks a Latin
 * word or a full stop at its end is drawn at the wrong end of it.
 */
export function isolated(text: string): string {
  return ARABIC_SCRIPT.test(text) ? '\u2068' + text + '\u2069' : text;
}
