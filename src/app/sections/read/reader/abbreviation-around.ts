/**
 * The abbreviations a tapped word may be a part of, as the text writes them, the widest first: "z. B." for a tap on
 * z or on B, "EE. UU.", "p. ex.", "e.g.", "n°" or "n.º" for a tap on the n, and "и т. д." before "т. д." for a tap
 * on any of the three. A word segmenter gives one part without its point or its sign, which is not what the
 * dictionary's entry is called. Three shapes: a word of one or two letters and then parts closed by a point ("и т.
 * д.", "и др.", "в т. ч.", "та ін."); parts of up to three letters each closed by a point, up to four of them with
 * at most one space between; up to four letters and a raised sign. Two more are single: letters on both sides of
 * a slash, or before one ("c/o", "N/A", "б/у", "c/ Mayor"), and last a word of up to five letters with the point
 * after it ("No.", "Art.", "в."), which the dictionary answers with the word and the abbreviation together. An
 * answer may be no abbreviation at all ("No. Yes.", "в г. Москве", any short word that ends a sentence), so the
 * caller asks the dictionary about each before it opens one.
 *
 * Each pattern begins with what must stand before the abbreviation (nothing, or no letter and no digit): a
 * look-behind would stop the whole script in a browser that does not know it.
 */
const AFTER_A_SHORT_WORD = /(^|[^\p{L}\p{N}])(\p{L}{1,2}[ \u00a0\u202f](?:\p{L}{1,3}\.[ \u00a0\u202f]?){0,3}\p{L}{1,3}\.)/gu;
const SEVERAL_PARTS = /(^|[^\p{L}\p{N}])((?:\p{L}{1,3}\.[ \u00a0\u202f]?){1,3}\p{L}{1,3}\.[ªº]?)/gu;
const WITH_A_SIGN = /(^|[^\p{L}\p{N}])(\p{L}{1,4}\.?[°ºª])/gu;
const WITH_A_SLASH = /(^|[^\p{L}\p{N}/])(\p{L}{1,3}\/\p{L}{1,3}|\p{L}{1,2}\/)(?![\p{L}\p{N}/])/gu;
const ONE_WORD_AND_A_POINT = /(^|[^\p{L}\p{N}.])(\p{L}{1,5}\.)(?![\p{L}\p{N}])/gu;

export function abbreviationsAround(text: string, start: number, end: number): string[] {
  const found: string[] = [];
  for (const pattern of [AFTER_A_SHORT_WORD, SEVERAL_PARTS, WITH_A_SIGN, WITH_A_SLASH, ONE_WORD_AND_A_POINT]) {
    for (const match of text.matchAll(pattern)) {
      const from = match.index + match[1].length;
      if (from > start || end > from + match[2].length) continue;
      const written = match[2].replace(/[\u00a0\u202f]/g, ' ');
      if (!found.includes(written)) found.push(written);
      break;
    }
  }
  return found;
}
