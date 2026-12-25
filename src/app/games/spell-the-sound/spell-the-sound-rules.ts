import {ChapterPlace} from '../../models/chapter-place.model';

/** One letter group over its sound; `unusual` when those letters rarely write that sound (tinted on the reveal). */
export interface SpellCell {
  letters: string;
  sound: string;
  unusual: boolean;
}

export interface SpellHomophone {
  word: string;
  meaning: string | null;
}

/** One word of a round, as /play/spell-the-sound/{language}/round answers it. */
export interface SpellWord {
  itemId: string;
  ipa: string;
  clipUrl: string | null;
  pos: string | null;
  meaning: string | null;
  /** Every spelling that counts, the lemma first. */
  accepted: string[];
  cells: SpellCell[];
  context: string | null;
  contextWord: string | null;
  sourceBookTitle: string | null;
  sourcePlace: ChapterPlace | null;
  homophones: SpellHomophone[];
}

export type SpellMode = 'eye' | 'ear';
export type SpellGrade = 'GOOD' | 'HARD' | 'AGAIN';
/** The hints that cost a grade: the other channel, and the meaning. */
export type SpellHint = 'hear' | 'ipa' | 'meaning';

/** What a typed answer was, before it is graded. */
export type Attempt = 'right' | 'homophone' | 'wrong' | 'empty';

/**
 * Case and outer spaces are ignored; diacritics, hyphens and apostrophes are the spelling, so they count. Any accepted
 * spelling counts (colour, color). Typing a word that sounds the same is not a miss.
 */
export function attempt(typed: string, word: SpellWord): Attempt {
  const value = typed.trim().toLowerCase();
  if (!value) return 'empty';
  if (word.accepted.some(spelling => spelling.toLowerCase() === value)) return 'right';
  if (word.homophones.some(homophone => homophone.word.toLowerCase() === value)) return 'homophone';
  return 'wrong';
}

/** Right with no help is Good; right after a hint or on the second try is Hard; not right is Again. Never Easy. */
export function gradeFor(right: boolean, secondTry: boolean, hints: readonly SpellHint[]): SpellGrade {
  if (!right) return 'AGAIN';
  return secondTry || hints.length > 0 ? 'HARD' : 'GOOD';
}

/** The sentence the word was met in, split around the word as met so the template can set it in bold. */
export function contextParts(context: string | null, word: string | null): {before: string; word: string; after: string} | null {
  if (!context || !word) return null;
  const at = context.toLowerCase().indexOf(word.toLowerCase());
  if (at < 0) return null;
  return {before: context.slice(0, at), word: context.slice(at, at + word.length), after: context.slice(at + word.length)};
}

/** The letter groups to look at again: the unusual ones of every word not spelled without help, each once. */
export function caughtSpellings(words: readonly SpellWord[]): {letters: string; sound: string}[] {
  const seen = new Set<string>();
  const caught: {letters: string; sound: string}[] = [];
  for (const word of words) {
    for (const cell of word.cells) {
      const sound = cell.sound.replace(/[ˈˌ]/g, '');
      const key = `${cell.letters}|${sound}`;
      if (!cell.unusual || seen.has(key)) continue;
      seen.add(key);
      caught.push({letters: cell.letters, sound: sound ? `/${sound}/` : '–'});
    }
  }
  return caught;
}
