/**
 * The abbreviation a tapped word is a part of, as the text writes it: "z. B." for a tap on z or on B, "EE. UU.",
 * "p. ex.", "e.g.", and "n°" or "n.º" for a tap on the n. A word segmenter gives one part without its point or its
 * sign, which is not what the dictionary's entry is called. Parts of up to three letters each closed by a point, up
 * to four of them with at most one space between; or up to four letters and a raised sign. The answer may be no
 * abbreviation at all ("No. Yes."), so the caller asks the dictionary before it opens it.
 */
const SEVERAL_PARTS = /(?<![\p{L}\p{N}])(?:\p{L}{1,3}\.[ \u00a0\u202f]?){1,3}\p{L}{1,3}\.[ªº]?/gu;
const WITH_A_SIGN = /(?<![\p{L}\p{N}])\p{L}{1,4}\.?[°ºª]/gu;

export function abbreviationAround(text: string, start: number, end: number): string | undefined {
  for (const pattern of [SEVERAL_PARTS, WITH_A_SIGN]) {
    for (const match of text.matchAll(pattern)) {
      if (match.index <= start && end <= match.index + match[0].length) return match[0].replace(/[\u00a0\u202f]/g, ' ');
    }
  }
  return undefined;
}
