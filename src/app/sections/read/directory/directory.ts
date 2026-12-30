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

export function matchingWorks(directory: Directory, term: string): Set<string> {
  const query = fold(term.trim());
  if (!query) return new Set();
  return new Set([...directory.authors, ...directory.series].flatMap(group =>
    [group.name, ...('aliases' in group ? group.aliases : [])].some(name => fold(name).includes(query)) ? group.works : []));
}

/** "British writer (1859–1930)" as its two parts, so the years can stand on their own and never break across a line. */
export function lifeOf(description: string): {role: string; years: string} {
  const years = /\s*\((\d{4})\s*[–-]\s*(\d{4})\)/.exec(description);
  return years ? {role: description.replace(years[0], '').trim(), years: years[1] + '–' + years[2]} : {role: description, years: ''};
}

export type AuthorOrder = 'name' | 'books' | 'year';

export interface AuthorFilter {
  term: string;
  /** A language to read in, in lower case; empty for any. */
  language: string;
  order: AuthorOrder;
}

export type AuthorTitle = Pick<Book, 'workSlug' | 'title' | 'language' | 'editionType'>;

export interface AuthorShelf {
  authors: Author[];
  titles: AuthorTitle[];
}

export interface AuthorTile {
  author: Author;
  years: string;
  /** How many of the author's books the shelf has, in the chosen language when there is one. */
  count: number;
  /** The author's only book here, which says more than "1 book". */
  only?: string;
  /** Wrote in the chosen language, rather than being translated into it. */
  native: boolean;
}

/** The languages the authors can be read in and how many of them, the fullest first. */
export function authorLanguages(shelf: AuthorShelf): {language: string; count: number}[] {
  const counts = new Map<string, number>();
  for (const {editions} of withEditions(shelf)) {
    for (const language of new Set(editions.map(b => b.language.toLowerCase()))) counts.set(language, (counts.get(language) ?? 0) + 1);
  }
  return [...counts].map(([language, count]) => ({language, count})).sort((a, b) => b.count - a.count || a.language.localeCompare(b.language));
}

/** The authors a reader narrowed the shelf to. A search knows their other names and the titles of their books. */
export function authorShelf(shelf: AuthorShelf, filter: AuthorFilter): AuthorTile[] {
  const words = fold(filter.term).split(/\s+/).filter(Boolean);
  return withEditions(shelf).flatMap(({author, editions}) => {
    const readable = editions.filter(b => !filter.language || b.language.toLowerCase() === filter.language);
    if (!readable.length) return [];
    const text = fold([author.name, ...author.aliases, ...editions.map(b => b.title)].join(' '));
    if (!words.every(word => text.includes(word))) return [];
    const works = new Set(readable.map(b => b.workSlug));
    const only = works.size === 1 ? readable.find(b => b.editionType === 'original') ?? readable[0] : undefined;
    return [{author, years: lifeOf(author.description).years, count: works.size, only: only?.title,
      native: ownLanguage(editions) === filter.language}];
  }).sort((a, b) => (filter.order === 'books' ? b.count - a.count : filter.order === 'year' ? born(a) - born(b) : 0)
    || surname(a.author.name).localeCompare(surname(b.author.name)) || a.author.name.localeCompare(b.author.name));
}

function withEditions(shelf: AuthorShelf): {author: Author; editions: AuthorTitle[]}[] {
  const byWork = new Map<string, AuthorTitle[]>();
  for (const book of shelf.titles) byWork.set(book.workSlug, [...byWork.get(book.workSlug) ?? [], book]);
  return shelf.authors.map(author => ({author, editions: author.works.flatMap(work => byWork.get(work) ?? [])}))
    .filter(({editions}) => editions.length > 0);
}

/** The language most of an author's originals are in. One published English text does not make Chekhov an English writer. */
function ownLanguage(editions: AuthorTitle[]): string {
  return shelfLanguages(editions.filter(b => b.editionType === 'original'))[0]?.language.toLowerCase() ?? '';
}

/** By the family name, as a shelf in a shop is. "Dumas fils" stays with Dumas, and a title after a comma is no name. */
function surname(name: string): string {
  return fold(name.split(',')[0].replace(/ fils$/, '')).split(' ').at(-1) ?? '';
}

const born = (tile: AuthorTile) => Number(tile.years.slice(0, 4)) || 9999;

export function startingPoint(books: Book[]): Book | undefined {
  const source = books.filter(b => b.editionType === 'original' || b.editionType === 'adaptation');
  const choices = new Set(books.map(b => b.language)).size > 1 && source.length ? source : books;
  return choices.filter(b => !b.sample && !b.levelProvisional && b.cefrLevel && b.wordCount > 0)
    .sort((a, b) => a.cefrLevel.localeCompare(b.cefrLevel) || a.wordCount - b.wordCount)[0];
}

export function preferred(books: Book[], current: Book): Book | undefined {
  const score = (b: Book) => Number(b.language === current.language) * 8
    + Number(b.editionType === current.editionType) * 4 + Number(b.cefrLevel === current.cefrLevel) * 2
    + Number(b.editionType === 'original');
  return [...books].sort((a, b) => score(b) - score(a))[0];
}

/** The languages a collection can be read in and how many of its works each one has: the fullest shelf first, then a language they were written in. */
export function shelfLanguages(books: AuthorTitle[]): {language: string; count: number}[] {
  const works = new Map<string, Set<string>>();
  for (const book of books) works.set(book.language, (works.get(book.language) ?? new Set()).add(book.workSlug));
  const written = new Set(books.filter(b => b.editionType === 'original').map(b => String(b.language)));
  return [...works].map(([language, slugs]) => ({language, count: slugs.size}))
    .sort((a, b) => b.count - a.count || Number(written.has(b.language)) - Number(written.has(a.language)) || a.language.localeCompare(b.language));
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

export interface SeriesTile {
  series: Series;
  writers: string;
  /** How many of its books the shelf has, and how many the series is known to have. */
  count: number;
  total: number;
  /** The first few to show, in the order the series page lists them. */
  covers: Book[];
}

/** The series with something to read, the fullest first. */
export function seriesShelf(directory: Directory, books: Book[]): SeriesTile[] {
  return directory.series.flatMap(series => {
    const editions = books.filter(b => series.works.includes(b.workSlug));
    if (!editions.length) return [];
    const rows = shelfRows(series.works, editions, openingLanguage(editions, []), series.order === 'ordered');
    const writers = directory.authors.filter(a => a.works.some(work => series.works.includes(work))).map(a => a.name).join(', ');
    return [{series, writers, count: rows.length, total: Math.max(rows.length, sequence(series).length), covers: rows.slice(0, 4).map(row => row.book)}];
  }).sort((a, b) => b.count - a.count || a.series.name.localeCompare(b.series.name));
}

export function sequence(group: Collection): Volume[] {
  return (group as Series).volumes ?? group.works.map(workSlug => ({workSlug}));
}

export function nextWork(series: Series, current: string): string | undefined {
  const order = series.order === 'ordered' ? sequence(series).map(v => v.workSlug) : series.works;
  return order[order.indexOf(current) + 1] ?? undefined;
}
