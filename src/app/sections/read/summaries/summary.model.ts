import {expectArray, expectNumber, expectRecord, expectString} from '../../../shared/runtime-validation';

export function parseSummaryTitle(value: unknown) {
  const book = expectRecord(value, 'summary.book');
  return {
    workSlug: expectString(book['workSlug'], 'book.workSlug'),
    editionSlug: expectString(book['editionSlug'], 'book.editionSlug'),
    title: expectString(book['title'], 'book.title'),
    author: expectString(book['author'], 'book.author'),
    year: expectNumber(book['year'], 'book.year'),
    coverUrl: book['coverUrl'] == null ? null : expectString(book['coverUrl'], 'book.coverUrl'),
    /** The language the book was written in; null from a server that does not say it yet. */
    language: book['language'] == null ? null : expectString(book['language'], 'book.language').toLowerCase(),
    /** The languages of our translations of the book that have this guide too. */
    translations: book['translations'] == null ? [] : expectArray(book['translations'], 'book.translations')
      .map(language => expectString(language, 'book.translation')),
  };
}

export type SummaryTitle = ReturnType<typeof parseSummaryTitle>;

export type SummaryOrder = 'title' | 'author' | 'year';

/** What the reader narrowed the shelf of guides to; kept in the address, so going back to it finds it as it was. */
export interface SummaryFilter {
  term: string;
  language: string;
  order: SummaryOrder;
}

/** Letters without case or accents: "eca" finds Eça de Queirós. */
function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Every language a guide can be read in, the book's own first. */
function languagesOf(book: SummaryTitle): string[] {
  return [...(book.language ? [book.language] : []), ...book.translations.map(language => language.toLowerCase())];
}

/** The languages the guides are read in, the one with the most guides first. */
export function summaryLanguages(books: readonly SummaryTitle[]): {language: string; count: number}[] {
  const counts = new Map<string, number>();
  for (const book of books) for (const language of new Set(languagesOf(book))) counts.set(language, (counts.get(language) ?? 0) + 1);
  return [...counts].map(([language, count]) => ({language, count})).sort((a, b) => b.count - a.count || a.language.localeCompare(b.language));
}

export function filterSummaries(books: readonly SummaryTitle[], filter: SummaryFilter, matches?: Set<string>): SummaryTitle[] {
  const words = plain(filter.term).split(/\s+/).filter(Boolean);
  const byTitle = (a: SummaryTitle, b: SummaryTitle) => a.title.localeCompare(b.title);
  // by the family name, as a shelf in a shop is
  const surname = (book: SummaryTitle) => book.author.split(' ').at(-1) ?? '';
  return books
    .filter(book => !filter.language || languagesOf(book).includes(filter.language))
    .filter(book => { const text = plain(book.title + ' ' + book.author); return matches?.has(book.workSlug) === true || words.every(word => text.includes(word)); })
    .sort((a, b) => (filter.order === 'author' ? surname(a).localeCompare(surname(b)) : filter.order === 'year' ? a.year - b.year : 0) || byTitle(a, b));
}

function notes(value: unknown) {
  return value == null ? [] : expectArray(value, 'summary.notes').map(item => {
    const note = expectRecord(item, 'summary.note');
    return {
      label: expectString(note['label'], 'note.label'),
      explanation: expectString(note['explanation'], 'note.explanation'),
    };
  });
}

export function parseSummary(value: unknown) {
  const summary = expectRecord(value, 'summary');
  const language = summary['language'] == null ? 'en' : expectString(summary['language'], 'summary.language');
  return {
    book: parseSummaryTitle(summary['book']),
    language,
    /** The language the book was written in; the guide is a translation when it differs from `language`. */
    original: summary['original'] == null ? language : expectString(summary['original'], 'summary.original'),
    quick: summary['quick'] == null ? null : expectString(summary['quick'], 'summary.quick'),
    detailed: summary['detailed'] == null ? null : expectString(summary['detailed'], 'summary.detailed'),
    ending: summary['ending'] == null ? null : expectString(summary['ending'], 'summary.ending'),
    characters: notes(summary['characters']),
    themes: notes(summary['themes']),
    nutshell: expectString(summary['nutshell'], 'summary.nutshell'),
    chapters: expectArray(summary['chapters'], 'summary.chapters').map(item => {
      const chapter = expectRecord(item, 'chapter');
      return {
        sequence: expectNumber(chapter['sequence'], 'chapter.sequence'),
        heading: expectString(chapter['heading'], 'chapter.heading'),
        recap: expectString(chapter['recap'], 'chapter.recap'),
      };
    }),
  };
}

/** What a guide's page is called in its own language, so it is found by readers who search in it. */
const PAGE_TITLES: Record<string, (title: string) => string> = {
  de: title => `${title}: Zusammenfassung nach Kapiteln`,
  es: title => `${title}: resumen por capítulos`,
  fr: title => `${title} : résumé par chapitre`,
  it: title => `${title}: riassunto capitolo per capitolo`,
  pt: title => `${title}: resumo por capítulos`,
  uk: title => `${title}: короткий зміст за розділами`,
};

export function summaryPageTitle(title: string, language: string): string {
  const named = PAGE_TITLES[language.toLowerCase().split('-')[0]];
  return (named ? named(title) : `${title} summary by chapter`) + ' | Almonium';
}

export function summaryPath(workSlug: string, language: string, original: string): string {
  const tag = language.toLowerCase();
  return '/summaries/' + workSlug + (tag === original.toLowerCase() ? '' : '/' + tag);
}

/** A language called by its own name: "Français", "Deutsch". */
export function languageName(language: string): string {
  try {
    const name = new Intl.DisplayNames([language], {type: 'language'}).of(language) ?? language;
    return name.charAt(0).toLocaleUpperCase(language) + name.slice(1);
  } catch {
    return language.toUpperCase();
  }
}
