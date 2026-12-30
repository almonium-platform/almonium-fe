import {CEFRLevel} from "../../models/userinfo.model";
import {LanguageCode} from "../../models/language.enum";
import {ChapterPlace, parseChapterPlace} from "../../models/chapter-place.model";
import {
  expectArray,
  expectBoolean,
  expectEnum,
  expectNullableNumber,
  expectNumber,
  expectRecord,
  expectString,
  expectUuid,
} from '../../shared/runtime-validation';
import {parseVocabulary, VocabularyProfile} from './vocabulary-profile';

/**
 * How a text is spelled, as the processor counted it from the words that are spelled differently: British or
 * American English, and German as it is spelled since the reform of 1996 or as it was before it. For Portuguese
 * it is the variety of the text, Brazilian or European: what its author wrote, or what our own text reads as.
 */
export type EditionSpelling = 'en-US' | 'en-GB' | 'mixed' | 'de-1996' | 'de-1901' | 'pt-BR' | 'pt-PT';

const LANGUAGE_CODES = Object.values(LanguageCode);
const CEFR_LEVELS = Object.values(CEFRLevel);
const SPELLINGS: readonly string[] = ['en-US', 'en-GB', 'mixed', 'de-1996', 'de-1901', 'pt-BR', 'pt-PT'];

/**
 * A level published as its first chapter alone; the rest is written when readers ask for it. `next` is the piece of
 * the original where the story goes on.
 */
export interface BookSample {
  /** How many chapters are here: nearly always one. */
  chapters: number;
  of: number;
  next: number | null;
  /** A collection: what is here is a story complete in itself, and not always the book's first. */
  oneStory?: boolean;
}

export interface Book {
  id: string;
  editionSlug: string;
  workSlug: string;
  title: string;
  otherTitles?: string[];
  author: string;
  description: string;
  /** One line that gives a reader a reason to open the book, in the interface language; null until one is written. */
  hook: string | null;
  /**
   * What the work is about, in the codes of the Thema subject list, the most telling first: its genre, themes and
   * form, and where and when it is set (`shelf-subjects.ts` reads them). Absent until the work has been described.
   */
  subjects?: string[];
  /**
   * What the book is about and why it is worth reading, in the interface language, where `description` is in the
   * book's own. Only the book page is sent it; null on the shelves and until one is written.
   */
  whyRead: string | null;
  publicationYear: number;
  coverUrl: string | null;
  wordCount: number;
  /** Absent on the shelves, and until the processor has counted the edition's words. */
  vocabulary?: VocabularyProfile;
  /** Absent for a text that is not English, has too few telling words, or has not been counted. */
  spelling?: EditionSpelling;
  /** An original whose spelling we brought to today's, in the English its author wrote; no word was changed. */
  spellingUpdated?: true;
  language: LanguageCode;
  cefrLevel: CEFRLevel;
  /**
   * True while nobody has judged the level (W21): the book was added as it arrived and `cefrLevel` is a stand-in
   * the server needs. It is never shown, filtered or sorted on; read the level through {@link ratedLevel}.
   */
  levelProvisional?: boolean;
  hasSummary?: boolean;
  /** Where this edition's summary is read, in the edition's own language. */
  summaryPath?: string;
  /** For a text nobody has checked yet: the library it was fetched from, by its kind, and when (W22). */
  arrivedFrom?: string;
  arrivedAt?: string;
  /** original, adaptation, machine_translation or human_translation; the shelf needs it to pick a tile's edition. */
  editionType?: string;
  literaryRegister?: string;
  /** The lowest level a faithful adaptation of the work reached both of its gates at, found per book; absent until one has. */
  adaptsTo?: CEFRLevel;
  progressPercentage: number | null;
  /** The piece of the text a reader stopped in, by the number a link names; null until a reader sends it. */
  currentChapter: number | null;
  /** The same place as the reader is told it, against `chapterCount`. */
  place: ChapterPlace | null;
  /** How many chapters the author wrote; null for an edition published before the processor said. */
  chapterCount: number | null;
  /** Only the first chapter of this level is here; absent for a whole book. */
  sample?: BookSample;
  isTranslation: boolean;
  hasParallelTranslation: boolean;
  hasTranslation: boolean;
  languageVariants: BookLanguageVariant[];
  favorite: boolean;
  onShelf?: boolean;
  originalLanguage?: LanguageCode;
  originalId?: string;
  /** The original's title when this edition is titled differently, e.g. a translation. */
  originalTitle?: string;
  translator?: string;
}

/** The piece of the text being read, by its number in the text; saved with the percentage. */
export interface ReadingPlace {
  chapter: number;
}

export interface BookMiniDetails {
  progressPercentage: number;
  languageVariants: BookLanguageVariant[];
  language: LanguageCode;
}

export interface BookLanguageVariant {
  /** Whether this edition can be read alongside the one requested. */
  aligned?: boolean;
  id: string;
  editionSlug: string;
  language: LanguageCode;
  editionType?: string;
  literaryRegister?: string;
  cefrLevel?: string;
  sourceEditionSlug?: string;
  /** Editorial's one sentence about the edition, shown under the Edition chips. */
  editionNote?: string;
  vocabulary?: VocabularyProfile;
  spelling?: EditionSpelling;
  sample?: BookSample;
}

export interface BookshelfView {
  continueReading: Book[];
  available: Book[];
  favorites: Book[];
  recent?: string[];
  finished?: {bookId: string; finishedAt: string}[];
}

export function parseBookshelfView(value: unknown): BookshelfView {
  const data = expectRecord(value, 'bookshelf');
  return {
    continueReading: parseBookArray(data['continueReading'], 'bookshelf.continueReading'),
    available: parseBookArray(data['available'], 'bookshelf.available'),
    recent: expectArray(data['recent'] ?? [], 'bookshelf.recent').map(id => expectUuid(id, 'recent.bookId')),
    finished: expectArray(data['finished'] ?? [], 'bookshelf.finished').map(value => {
      const item = expectRecord(value, 'completion');
      return {bookId: expectUuid(item['bookId'], 'completion.bookId'), finishedAt: expectString(item['finishedAt'], 'completion.finishedAt')};
    }),
    favorites: parseBookArray(data['favorites'], 'bookshelf.favorites'),
  };
}

export function parseBooks(value: unknown): Book[] {
  return parseBookArray(value, 'books');
}

export function parseBookMiniDetails(value: unknown): BookMiniDetails {
  const data = expectRecord(value, 'book');
  return {
    progressPercentage: expectNumber(data['progressPercentage'], 'book.progressPercentage'),
    language: expectEnum(data['language'], LANGUAGE_CODES, 'book.language'),
    languageVariants: parseLanguageVariants(data['languageVariants'], 'book.languageVariants'),
  };
}

export function parseBook(value: unknown, path = 'book'): Book {
  const data = expectRecord(value, path);
  return {
    id: expectUuid(data['id'], `${path}.id`),
    editionSlug: expectString(data['editionSlug'], `${path}.editionSlug`),
    workSlug: expectString(data['workSlug'], `${path}.workSlug`),
    title: expectString(data['title'], `${path}.title`),
    ...(data['otherTitles'] == null ? {} : {
      otherTitles: expectArray(data['otherTitles'], `${path}.otherTitles`)
        .map((title, i) => expectString(title, `${path}.otherTitles[${i}]`)),
    }),
    author: expectString(data['author'], `${path}.author`),
    description: data['description'] === null
      ? ''
      : expectString(data['description'], `${path}.description`),
    hook: parsePitch(data['hook']),
    ...(Array.isArray(data['subjects']) && data['subjects'].length > 0 ? {
      subjects: data['subjects'].map((code, i) => expectString(code, `${path}.subjects[${i}]`)),
    } : {}),
    whyRead: parsePitch(data['whyRead']),
    publicationYear: expectNumber(data['publicationYear'], `${path}.publicationYear`),
    coverUrl: data['coverUrl'] === null
      ? null
      : expectString(data['coverUrl'], `${path}.coverUrl`),
    wordCount: expectNumber(data['wordCount'], `${path}.wordCount`),
    ...parseVocabulary(data['vocabulary'], `${path}.vocabulary`),
    ...parseSpelling(data['spelling']),
    ...(data['spellingUpdated'] === true ? {spellingUpdated: true as const} : {}),
    language: expectEnum(data['language'], LANGUAGE_CODES, `${path}.language`),
    cefrLevel: expectEnum(data['cefrLevel'], CEFR_LEVELS, `${path}.cefrLevel`),
    ...(data['levelProvisional'] === true ? {levelProvisional: true} : {}),
    ...(data['hasSummary'] === true ? {hasSummary: true} : {}),
    ...(typeof data['summaryPath'] === 'string' ? {summaryPath: data['summaryPath']} : {}),
    ...optionalString(data['arrivedFrom'], 'arrivedFrom', path),
    ...optionalString(data['arrivedAt'], 'arrivedAt', path),
    ...optionalString(data['editionType'], 'editionType', path),
    ...optionalString(data['literaryRegister'], 'literaryRegister', path),
    ...optionalEnum(data['adaptsTo'], CEFR_LEVELS, 'adaptsTo', path),
    progressPercentage: expectNullableNumber(data['progressPercentage'], `${path}.progressPercentage`),
    currentChapter: data['currentChapter'] === undefined ? null : expectNullableNumber(data['currentChapter'], `${path}.currentChapter`),
    place: parseChapterPlace(data['place'], `${path}.place`),
    chapterCount: data['chapterCount'] === undefined ? null : expectNullableNumber(data['chapterCount'], `${path}.chapterCount`),
    ...parseSample(data['sample']),
    isTranslation: expectBoolean(data['isTranslation'], `${path}.isTranslation`),
    hasParallelTranslation: expectBoolean(
      data['hasParallelTranslation'],
      `${path}.hasParallelTranslation`,
    ),
    hasTranslation: expectBoolean(data['hasTranslation'], `${path}.hasTranslation`),
    languageVariants: data['languageVariants'] === undefined
      ? []
      : parseLanguageVariants(data['languageVariants'], `${path}.languageVariants`),
    onShelf: data['onShelf'] === true,
    favorite: data['favorite'] === undefined
      ? false
      : expectBoolean(data['favorite'], `${path}.favorite`),
    ...optionalEnum(data['originalLanguage'], LANGUAGE_CODES, 'originalLanguage', path),
    ...optionalUuid(data['originalId'], 'originalId', path),
    ...optionalString(data['originalTitle'], 'originalTitle', path),
    ...optionalString(data['translator'], 'translator', path),
  };
}

/** A label a newer server invents is read as no label: it is a fact beside the book, never a reason to refuse it. */
function parseSpelling(value: unknown): {spelling?: EditionSpelling} {
  return typeof value === 'string' && SPELLINGS.includes(value) ? {spelling: value as EditionSpelling} : {};
}

function parseSample(value: unknown): {sample?: BookSample} {
  if (value == null) return {};
  const data = expectRecord(value, 'sample');
  return {
    sample: {
      chapters: expectNumber(data['chapters'], 'sample.chapters'),
      of: expectNumber(data['of'], 'sample.of'),
      next: data['next'] == null ? null : expectNumber(data['next'], 'sample.next'),
      ...(data['oneStory'] === true ? {oneStory: true} : {}),
    },
  };
}

/** "first chapter", or "one story" of a collection, beside a level that holds nothing more yet; nothing for a whole book. */
export function sampleLabel(edition: {sample?: BookSample}): string | null {
  const sample = edition.sample;
  if (!sample) return null;
  if (sample.oneStory) return sample.chapters === 1 ? $localize`one story` : $localize`${sample.chapters}:count: stories`;
  return sample.chapters === 1 ? $localize`first chapter` : $localize`first ${sample.chapters}:count: chapters`;
}

/** The selling texts are extras beside the book: a server that sends none, or something that is no text, leaves the book as it was. */
function parsePitch(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function parseBookArray(value: unknown, path: string): Book[] {
  return expectArray(value, path).map((book, index) => parseBook(book, `${path}[${index}]`));
}

function parseLanguageVariants(value: unknown, path: string): BookLanguageVariant[] {
  return expectArray(value, path).map((variant, index) => {
    const itemPath = `${path}[${index}]`;
    const data = expectRecord(variant, itemPath);
    return {
      aligned: data['aligned'] === true,
      id: expectUuid(data['id'], `${itemPath}.id`),
      editionSlug: expectString(data['editionSlug'], `${itemPath}.editionSlug`),
      language: expectEnum(data['language'], LANGUAGE_CODES, `${itemPath}.language`),
      ...(data['editionType'] == null ? {} : {editionType: expectString(data['editionType'], `${itemPath}.editionType`)}),
      ...(data['literaryRegister'] == null ? {} : {literaryRegister: expectString(data['literaryRegister'], `${itemPath}.literaryRegister`)}),
      ...(data['cefrLevel'] == null ? {} : {cefrLevel: expectString(data['cefrLevel'], `${itemPath}.cefrLevel`)}),
      ...(data['sourceEditionSlug'] == null ? {} : {sourceEditionSlug: expectString(data['sourceEditionSlug'], `${itemPath}.sourceEditionSlug`)}),
      ...(data['editionNote'] == null ? {} : {editionNote: expectString(data['editionNote'], `${itemPath}.editionNote`)}),
      ...parseVocabulary(data['vocabulary'], `${itemPath}.vocabulary`),
      ...parseSpelling(data['spelling']),
      ...parseSample(data['sample']),
    };
  });
}

function optionalString<K extends 'arrivedFrom' | 'arrivedAt' | 'translator' | 'originalTitle' | 'editionType' | 'literaryRegister'>(
  value: unknown,
  key: K,
  path: string,
): Partial<Pick<Book, K>> {
  return value === null || value === undefined
    ? {}
    : {[key]: expectString(value, `${path}.${key}`)} as Partial<Pick<Book, K>>;
}

function optionalUuid(
  value: unknown,
  key: 'originalId',
  path: string,
): Partial<Pick<Book, 'originalId'>> {
  return value === null || value === undefined
    ? {}
    : {[key]: expectUuid(value, `${path}.${key}`)};
}

function optionalEnum<K extends 'originalLanguage' | 'adaptsTo'>(
  value: unknown,
  values: readonly (LanguageCode | CEFRLevel)[],
  key: K,
  path: string,
): Partial<Pick<Book, K>> {
  return value === null || value === undefined
    ? {}
    : {[key]: expectEnum(value, values, `${path}.${key}`)} as Partial<Pick<Book, K>>;
}

/** A book's level once somebody has judged it; null for a book added as it arrived, whose level is a stand-in. */
export function ratedLevel(book: Pick<Book, 'cefrLevel' | 'levelProvisional'>): CEFRLevel | null {
  return book.levelProvisional ? null : book.cefrLevel;
}

/** What stands in the level slot: the level, or "Not rated" for a book nobody has judged yet (W21). */
export function levelLabel(book: Pick<Book, 'cefrLevel' | 'levelProvisional'>): string {
  return ratedLevel(book) ?? $localize`Not rated`;
}
