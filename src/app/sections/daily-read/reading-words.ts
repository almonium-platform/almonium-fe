export interface Part {
  text: string;
  start: number;
  word: boolean;
  target?: string;
}

/** Keep punctuation and spacing intact. Offsets for Discover count code points, including before a repeated word. */
export function partsOf(text: string, language: string, words: string[]): Part[] {
  const parts: Part[] = [];
  const lower = text.toLowerCase();
  const targets = [...words].sort((a, b) => b.length - a.length);
  let end = 0;
  let target: string | undefined;
  for (const part of new Intl.Segmenter(language, {granularity: 'word'}).segment(text)) {
    if (part.index >= end) {
      target = targets.find(word => lower.startsWith(word.toLowerCase(), part.index) &&
        (/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(word) || !/^[\p{L}\p{N}\p{M}]/u.test(text.slice(part.index + word.length))));
      end = target ? part.index + target.length : 0;
    }
    parts.push({text: part.segment, start: Array.from(text.slice(0, part.index)).length, word: !!part.isWordLike, target});
  }
  return parts;
}
