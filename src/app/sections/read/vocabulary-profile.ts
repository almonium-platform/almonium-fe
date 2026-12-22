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
  width: number;
}

export interface VocabularyComparison<T> {
  /** The share of the text the figures stand for. */
  percent: 95 | 98;
  /** The edition that asks for the most words first. */
  rows: VocabularyRow<T>[];
}

/** Past this a figure stops meaning anything to a learner, and the group is told at 95% instead. */
const LARGEST_USEFUL_FIGURE = 30_000;

/**
 * The counted editions side by side, all at one share: 98%, where reading is comfortable, unless one of them asks for
 * more words there than anybody would set out to learn. Null when nothing useful can be said.
 */
export function compareVocabulary<T extends {vocabulary?: VocabularyProfile}>(editions: readonly T[]): VocabularyComparison<T> | null {
  const counted = editions.filter(edition => edition.vocabulary);
  if (counted.length === 0) return null;
  for (const percent of [98, 95] as const) {
    const figures = counted.map(edition => percent === 98 ? edition.vocabulary!.wordsFor98 : edition.vocabulary!.wordsFor95);
    if (figures.some(figure => figure === null || figure > LARGEST_USEFUL_FIGURE)) continue;
    const words = figures.map(figure => roundWords(figure!));
    const most = Math.max(...words);
    const rows = counted.map((edition, index) => ({edition, words: words[index], width: Math.round(words[index] / most * 100)}));
    return {percent, rows: rows.sort((a, b) => b.words - a.words)};
  }
  return null;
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
