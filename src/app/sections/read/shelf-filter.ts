import {LanguageCode} from '../../models/language.enum';
import {Book, EditionSpelling} from './book.model';
import {SubjectChoice, about, subjectWords} from './shelf-subjects';

/**
 * What narrows the shelf. Every part is asked of an edition, before editions are grouped into works, so a work
 * stays on the shelf as long as one of its editions passes and its tile opens an edition that did.
 */
export interface ShelfFilter {
  /** The language to read in; empty for every language. Only a visitor chooses: a member's shelf is one language. */
  language: LanguageCode | '';
  /** The kinds of text wanted; none chosen is every kind, and "originals only" is the first alone. */
  kinds: ReadonlySet<TextKind>;
  /** British or American, Brazilian or European, reformed German or not; null for any. */
  spelling: EditionSpelling | null;
  length: LengthBand | null;
  /** Only books that can be read beside a translation. */
  parallel: boolean;
  /** What the book is to be about: a genre, a theme, where and when it is set; each null for any. */
  about: SubjectChoice;
  /** What was typed, trimmed and lower-cased. */
  term: string;
}

/** What a text is: as its author wrote it, rewritten to an easier level, or put into another language by a model. */
export type TextKind = 'original' | 'adapted' | 'translation';
export const TEXT_KINDS: readonly TextKind[] = ['original', 'adapted', 'translation'];

export type LengthBand = 'short' | 'medium' | 'long';
export const LENGTH_BANDS: readonly LengthBand[] = ['short', 'medium', 'long'];

/** A page is 250 words, as the shelf has always counted it. */
const WORDS_PER_PAGE = 250;
/** A short book is one an evening or two finishes; a long one is a commitment. */
const SHORT_PAGES = 100;
const LONG_PAGES = 300;

export function pagesOf(wordCount: number): number {
  return Math.max(1, Math.ceil(wordCount / WORDS_PER_PAGE));
}

export function lengthBand(wordCount: number): LengthBand {
  const pages = pagesOf(wordCount);
  if (pages < SHORT_PAGES) return 'short';
  return pages > LONG_PAGES ? 'long' : 'medium';
}

/**
 * The kind of an edition's text. A human translation counts as a translation; a type this client does not know is
 * no kind at all, and such an edition is never filtered out by kind.
 */
export function textKind(editionType: string | undefined | null): TextKind | null {
  switch (editionType) {
    case 'original': return 'original';
    case 'adaptation': return 'adapted';
    case 'machine_translation':
    case 'human_translation': return 'translation';
    default: return null;
  }
}

export function passes(book: Book, filter: ShelfFilter): boolean {
  if (filter.language && book.language !== filter.language) return false;
  const kind = textKind(book.editionType);
  if (kind && filter.kinds.size > 0 && !filter.kinds.has(kind)) return false;
  // a text whose spelling nobody counted, or that mixes both, is not offered as either
  if (filter.spelling && book.spelling !== filter.spelling) return false;
  if (filter.length && lengthBand(book.wordCount) !== filter.length) return false;
  if (filter.parallel && !book.hasParallelTranslation) return false;
  if (!about(book.subjects, filter.about)) return false;
  return !filter.term || matchesTerm(book, filter.term);
}

/** A hook is searched from this many letters on: "war" and "sea" are words about a book, "a" and "of" are not. */
const HOOK_TERM_LENGTH = 3;

/**
 * Whether a book answers what was typed: its title, its author, the titles its other editions carry, or, for a
 * word of three letters or more, the line that says what the book is about or one of the shelf's names for it
 * ("horror", "short stories", "France").
 */
export function matchesTerm(book: Pick<Book, 'title' | 'author' | 'otherTitles' | 'hook' | 'subjects'>, term: string): boolean {
  if (book.title.toLowerCase().includes(term) || (book.author ?? '').toLowerCase().includes(term)) return true;
  if (book.otherTitles?.some(title => title.toLowerCase().includes(term))) return true;
  if (term.length < HOOK_TERM_LENGTH) return false;
  return (book.hook ?? '').toLowerCase().includes(term) || subjectWords(book.subjects).includes(term);
}

/** The kinds of text the shelf holds, in the order they are offered: a kind with no book is not a choice. */
export function kindsOn(books: readonly Book[]): TextKind[] {
  const present = new Set(books.map(book => textKind(book.editionType)));
  return TEXT_KINDS.filter(kind => present.has(kind));
}

/** The two spellings a language is read in, in the order they are offered. `mixed` is an answer, never a choice. */
const VARIETIES: Partial<Record<LanguageCode, readonly EditionSpelling[]>> = {
  [LanguageCode.EN]: ['en-GB', 'en-US'],
  [LanguageCode.PT]: ['pt-BR', 'pt-PT'],
  [LanguageCode.DE]: ['de-1996', 'de-1901'],
};

/**
 * The spellings to offer for a language: both of its varieties, and only when the shelf holds books in each.
 * A language read one way, or a shelf with one variety on it, offers nothing to choose.
 */
export function spellingChoices(books: readonly Book[], language: LanguageCode | '' | null): EditionSpelling[] {
  const varieties = language ? VARIETIES[language] : undefined;
  if (!varieties) return [];
  const present = new Set(books.filter(book => book.language === language).map(book => book.spelling));
  return varieties.every(variety => present.has(variety)) ? [...varieties] : [];
}

export interface LanguageCount {
  language: LanguageCode;
  /** How many works can be read in it, whatever the kind of text. */
  works: number;
}

/** The languages on the shelf with the works each can be read in, the fullest first. */
export function languageCounts(books: readonly Book[]): LanguageCount[] {
  const works = new Map<LanguageCode, Set<string>>();
  for (const book of books) {
    const slugs = works.get(book.language);
    if (slugs) slugs.add(book.workSlug);
    else works.set(book.language, new Set([book.workSlug]));
  }
  return [...works]
    .map(([language, slugs]) => ({language, works: slugs.size}))
    .sort((a, b) => b.works - a.works || a.language.localeCompare(b.language));
}
