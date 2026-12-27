import type {Book} from '../book.model';

export interface Collection {
  slug: string;
  name: string;
  works: string[];
}
export interface Author extends Collection {
  wikidataId?: string;
  aliases: string[];
  description: string;
  guide: string;
  portrait?: string;
  credit?: string;
}
export interface Volume {
  workSlug?: string | null;
  catalogWorkId?: string;
  title?: string;
  requestable?: boolean;
}
export interface Series extends Collection {
  volumes?: Volume[];
  order: 'ordered' | 'independent' | 'catalog';
}
export interface Directory {
  authors: Author[];
  series: Series[];
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/['’.-]/g, '');

/** Search the people themselves, keeping each author once even when several aliases match. */
export function authorShelf(authors: readonly Author[], term: string, mostBooks: boolean): Author[] {
  const query = fold(term.trim());
  return authors.filter(a => !query || [a.name, ...a.aliases].some(name => fold(name).includes(query)))
    .sort((a, b) => (mostBooks ? b.works.length - a.works.length : 0) ||
      a.name.localeCompare(b.name, 'en', {sensitivity: 'base'}));
}

export function matchingWorks(directory: Directory, term: string): Set<string> {
  const query = fold(term.trim());
  if (!query) return new Set();
  return new Set([...directory.authors, ...directory.series].flatMap(group =>
    [group.name, ...('aliases' in group ? group.aliases : [])].some(name => fold(name).includes(query)) ? group.works : []));
}

export function startingPoint(books: Book[]): Book | undefined {
  const source = books.filter(b => b.editionType === 'original' || b.editionType === 'adaptation');
  const choices = new Set(books.map(b => b.language)).size > 1 && source.length ? source : books;
  return choices.filter(b => !b.levelProvisional && b.cefrLevel && b.wordCount > 0)
    .sort((a, b) => a.cefrLevel.localeCompare(b.cefrLevel) || a.wordCount - b.wordCount)[0];
}

export function preferred(books: Book[], current: Book): Book | undefined {
  const score = (b: Book) => Number(b.language === current.language) * 8
    + Number(b.editionType === current.editionType) * 4 + Number(b.cefrLevel === current.cefrLevel) * 2
    + Number(b.editionType === 'original');
  return [...books].sort((a, b) => score(b) - score(a))[0];
}

/** The languages a collection can be read in and how many of its works each one has, the fullest shelf first. */
export function shelfLanguages(books: Book[]): {language: string; count: number}[] {
  const works = new Map<string, Set<string>>();
  for (const book of books) works.set(book.language, (works.get(book.language) ?? new Set()).add(book.workSlug));
  return [...works].map(([language, slugs]) => ({language, count: slugs.size}))
    .sort((a, b) => b.count - a.count || a.language.localeCompare(b.language));
}

/** The shelf a visitor starts at: a language they asked for, else the one most of the works were written in. */
export function openingLanguage(books: Book[], asked: (string | null | undefined)[]): string {
  const wish = asked.find(language => books.some(b => b.language === language));
  const written = shelfLanguages(books.filter(b => b.editionType === 'original'));
  return wish ?? (written.length ? written : shelfLanguages(books))[0]?.language ?? '';
}

export interface ShelfRow {
  /** The edition the title and the cover open: the author's own text where the language has it. */
  book: Book;
  /** Every edition in the language, the easiest first; none when the work is not in that language yet. */
  editions: Book[];
  /** The work's place in a series meant to be read in order. */
  number: number;
}

/** One row a work. A work the language lacks keeps its row, or a gap in a series would go unsaid. */
export function shelfRows(works: string[], books: Book[], language: string, ordered: boolean): ShelfRow[] {
  const originalFirst = (a: Book, b: Book) => Number(b.editionType === 'original') - Number(a.editionType === 'original');
  const easiestFirst = (a: Book, b: Book) => a.cefrLevel.localeCompare(b.cefrLevel);
  const rows = works.flatMap((slug, i) => {
    const all = books.filter(b => b.workSlug === slug);
    if (!all.length) return [];
    const editions = all.filter(b => String(b.language) === language).sort((a, b) => easiestFirst(a, b) || -originalFirst(a, b));
    const book = [...editions.length ? editions : all].sort((a, b) => originalFirst(a, b) || easiestFirst(a, b))[0];
    return [{book, editions, number: i + 1}];
  });
  return ordered ? rows : rows.sort((a, b) => a.book.publicationYear - b.book.publicationYear);
}

export function sequence(group: Collection): Volume[] {
  return (group as Series).volumes ?? group.works.map(workSlug => ({workSlug}));
}

export function nextWork(series: Series, current: string): string | undefined {
  const order = series.order === 'ordered' ? sequence(series).map(v => v.workSlug) : series.works;
  return order[order.indexOf(current) + 1] ?? undefined;
}
