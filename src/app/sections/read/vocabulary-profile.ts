import {expectArray, expectNullableNumber, expectNumber, expectRecord} from '../../shared/runtime-validation';

/**
 * How large a vocabulary an edition's text asks for, as the processor counted it. The word figures are headwords of
 * the edition's language from the most frequent down, so editions compare only within one language.
 */
export interface VocabularyProfile {
  words: number;
  names: number;
  headwords: number;
  sentenceWords: number | null;
  wordsFor95: number | null;
  wordsFor98: number | null;
  /** The share of the text known at each vocabulary size, from 0 to 1, smallest size first. */
  coverage: {words: number; share: number}[];
}

/** One edition on the comparison: the vocabulary it asks for, and that figure against the largest of the group. */
export interface VocabularyRow<T> {
  edition: T;
  words: number;
  /** The text asks for more words than `words`, which is then the most the comparison says. */
  beyond: boolean;
  width: number;
}

/**
 * The share of the text every figure stands for: enough to follow a story and tap the words that are left. One share
 * for every book, so two figures can always be compared.
 */
export const KNOWN_PERCENT = 95;

/**
 * Past this the word lists are too thin to tell one figure from another (an old spelling is enough to double it), so a
 * text that asks for more is told as "30,000+".
 */
const LARGEST_FIGURE = 30_000;

/** The languages people learn here. A text in any other one is read as a translation, and nobody needs its words. */
const LEARNED_LANGUAGES: ReadonlySet<string> = new Set(['DE', 'EN', 'ES', 'FR', 'IT', 'PT']);

/** The counted editions of one language side by side, the one that asks for the most words first. Null when none is. */
export function compareVocabulary<T extends {language: string; vocabulary?: VocabularyProfile}>(editions: readonly T[]): VocabularyRow<T>[] | null {
  const counted = editions
    .filter(edition => edition.vocabulary && LEARNED_LANGUAGES.has(edition.language))
    // no figure at all means too many of its words are on no list, which is more than any figure
    .map(edition => ({edition, figure: edition.vocabulary!.wordsFor95 ?? Number.MAX_SAFE_INTEGER}))
    .sort((a, b) => b.figure - a.figure);
  if (counted.length === 0) return null;
  const told = (figure: number) => roundWords(Math.min(figure, LARGEST_FIGURE));
  return counted.map(({edition, figure}) => ({
    edition,
    words: told(figure),
    beyond: figure > LARGEST_FIGURE,
    width: Math.round(told(figure) / told(counted[0].figure) * 100),
  }));
}

/** An estimate says so: to the hundred, never to the word. */
export function roundWords(words: number): number {
  return Math.max(100, Math.round(words / 100) * 100);
}

export function parseVocabulary(value: unknown, path: string): {vocabulary?: VocabularyProfile} {
  if (value === null || value === undefined) return {};
  const data = expectRecord(value, path);
  return {
    vocabulary: {
      words: expectNumber(data['words'], `${path}.words`),
      names: expectNumber(data['names'], `${path}.names`),
      headwords: expectNumber(data['headwords'], `${path}.headwords`),
      sentenceWords: expectNullableNumber(data['sentenceWords'], `${path}.sentenceWords`),
      wordsFor95: expectNullableNumber(data['wordsFor95'], `${path}.wordsFor95`),
      wordsFor98: expectNullableNumber(data['wordsFor98'], `${path}.wordsFor98`),
      coverage: expectArray(data['coverage'], `${path}.coverage`).map((row, index) => {
        const point = expectRecord(row, `${path}.coverage[${index}]`);
        return {
          words: expectNumber(point['words'], `${path}.coverage[${index}].words`),
          share: expectNumber(point['share'], `${path}.coverage[${index}].share`),
        };
      }),
    },
  };
}
