import {expectArray, expectNullableString, expectNumber, expectRecord, expectString} from '../../shared/runtime-validation';
import type {ExampleParts} from './word-sheet';

const EDITION_TYPES = ['original', 'adaptation', 'machine_translation', 'human_translation'] as const;
export type BookEditionType = typeof EDITION_TYPES[number];

/** The edition a book sentence was taken from. */
export interface BookExampleSource {
  editionSlug: string;
  title: string;
  author: string | null;
  cefrLevel: string | null;
  editionType: BookEditionType;
}

/** One sentence of a book in the library that uses the looked-up word in one of its meanings. */
export interface BookExample {
  text: string;
  /** Where the word stands in `text`, counted in Unicode code points; the end is exclusive. */
  wordStart: number;
  wordEnd: number;
  /** The chapter that holds the sentence: `BookChapter.sequence`, which is the reader's chapter key. */
  chapterSequence: number;
  book: BookExampleSource;
}

/** A book sentence as the sheet shows it: split around its word, with its source line and the way into the reader. */
export interface ShownBookExample {
  parts: ExampleParts;
  source: string;
  link: string[];
  query: {passage: string};
}

/** The reader finds the sentence by its text; this much of it is enough to find it and keeps the address short. */
export const PASSAGE_LENGTH = 300;

/**
 * The book sentences of an entry by the `key` of the sense they show. A sense with none is left out, and so is a
 * sentence from a kind of edition this build has no words for: it could not say whose text the sentence is.
 */
export function parseBookExamples(value: unknown): Map<string, BookExample[]> {
  const answer = expectRecord(value, 'bookExamples');
  const bySense = new Map<string, BookExample[]>();
  expectArray(answer['senses'], 'bookExamples.senses').forEach((item, index) => {
    const path = `bookExamples.senses[${index}]`;
    const sense = expectRecord(item, path);
    const examples = expectArray(sense['examples'], `${path}.examples`)
      .map((example, at) => parseBookExample(example, `${path}.examples[${at}]`))
      .filter(example => example !== null);
    if (examples.length) bySense.set(expectString(sense['senseKey'], `${path}.senseKey`), examples);
  });
  return bySense;
}

function parseBookExample(value: unknown, path: string): BookExample | null {
  const example = expectRecord(value, path);
  const book = expectRecord(example['book'], `${path}.book`);
  const editionType = EDITION_TYPES.find(type => type === book['editionType']);
  if (!editionType) return null;
  return {
    text: expectString(example['text'], `${path}.text`),
    wordStart: expectNumber(example['wordStart'], `${path}.wordStart`),
    wordEnd: expectNumber(example['wordEnd'], `${path}.wordEnd`),
    chapterSequence: expectNumber(example['chapterSequence'], `${path}.chapterSequence`),
    book: {
      editionSlug: expectString(book['editionSlug'], `${path}.book.editionSlug`),
      title: expectString(book['title'], `${path}.book.title`),
      author: expectNullableString(book['author'], `${path}.book.author`),
      cefrLevel: expectNullableString(book['cefrLevel'], `${path}.book.cefrLevel`),
      editionType,
    },
  };
}

/**
 * The sentence split around its word. The server counts the word's place in code points and a JavaScript string
 * counts UTF-16 units, so the sentence is cut by code points: a letter outside the basic plane before the word
 * would otherwise move the emphasis one letter to the left.
 */
export function bookExampleParts(example: BookExample): ExampleParts {
  const points = Array.from(example.text);
  const start = Math.max(0, Math.min(points.length, example.wordStart));
  const end = Math.max(start, Math.min(points.length, example.wordEnd));
  return {
    text: example.text,
    before: points.slice(0, start).join(''),
    word: points.slice(start, end).join(''),
    after: points.slice(end).join(''),
  };
}

/**
 * The line under a book sentence: the title, then whose text it is. Only an original names its author, because only
 * there are the words the author's; a level and a translation are our text and say so.
 */
export function bookSourceLine(book: BookExampleSource): string {
  switch (book.editionType) {
    case 'original':
      return book.author ? $localize`${book.title}:title: · ${book.author}:author:` : book.title;
    case 'adaptation':
      return book.cefrLevel ? $localize`${book.title}:title: · ${book.cefrLevel}:level: version` : $localize`${book.title}:title: · adapted version`;
    case 'machine_translation':
    case 'human_translation':
      return $localize`${book.title}:title: · translation`;
  }
}

/** The sentence as the reader's `passage` parameter: cut by code points, so that no letter is cut in half. */
export function passageOf(text: string): string {
  return Array.from(text).slice(0, PASSAGE_LENGTH).join('').trim();
}

export function shownBookExample(example: BookExample): ShownBookExample {
  return {
    parts: bookExampleParts(example),
    source: bookSourceLine(example.book),
    link: ['/books', example.book.editionSlug, String(example.chapterSequence)],
    query: {passage: passageOf(example.text)},
  };
}
