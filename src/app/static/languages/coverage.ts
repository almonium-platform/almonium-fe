import {environment} from '../../../environments/environment';
import {Book, ratedLevel} from '../../sections/read/book.model';

// Topic IDs must come from the Studio instance that runs the resolver.
export const studioLanguages = (environment.production ? 'https://studio.almonium.com' : 'http://localhost:8000') +
  '/api/v1/public/languages/';

export interface StudioLanguage {
  grammar?: Record<string, string>;
  bookLanguage: boolean;
  model: string | null;
  headwordSource: 'surface' | 'tokenizer' | 'model' | null;
  simplemmaCode: string | null;
  frequencyCode: string | null;
  writer: 'live' | 'trial' | null;
  audioProduction: boolean;
  translationTarget: boolean;
  langid: boolean;
  lingua: boolean;
  sentenceSplitter: 'model' | 'rules' | null;
}

export interface Artifacts {
  profiles: string[];
  summaries: string[];
}

interface Meaning {
  language: string;
  cefr: string | null;
  target: string | null;
  senses: number;
  examples: number;
  notes: number;
}

export interface Dictionary {
  writers: string[];
  guides: Record<string, {prefixes: number; suffixes: number; words: number}>;
  entries: {language: string; entries: number; lexemes: number; ipa: number; forms: number}[];
  varieties: {language: string; variety: string; engine: string | null}[];
  meanings: Meaning[];
}

export interface IndexCounts {
  language: string;
  spellings: number;
  mapped: number;
  suggestions: number;
  reviewed: number;
}

export const levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export function distribution(counts: Map<string, number>): string {
  return [...counts].sort(([a], [b]) => a.localeCompare(b))
    .map(([level, count]) => level + ' · ' + count.toLocaleString()).join('   ');
}

export function libraryCounts(books: Book[], artifacts?: Artifacts | null, examples?: Record<string, number> | null) {
  const summaries = new Set(artifacts?.summaries);
  const profiles = new Set(artifacts?.profiles);
  const works = (rows: Book[]) => new Set(rows.map(book => book.workSlug)).size;
  const byLevel = new Map<string, number>();
  for (const book of books) {
    const level = ratedLevel(book) ?? '?';
    byLevel.set(level, (byLevel.get(level) ?? 0) + 1);
  }
  return {
    books: works(books),
    editions: books.length,
    originals: books.filter(book => book.editionType === 'original').length,
    adaptations: books.filter(book => book.editionType === 'adaptation').length,
    translations: books.filter(book => book.editionType?.endsWith('_translation')).length,
    parallel: works(books.filter(book => book.hasParallelTranslation)),
    summaries: works(books.filter(book => summaries.has(book.editionSlug))),
    profiles: books.filter(book => profiles.has(book.editionSlug)).length,
    examples: books.reduce((n, book) => n + (examples?.[book.editionSlug] ?? 0), 0),
    words: books.reduce((n, book) => n + book.wordCount, 0),
    levels: distribution(byLevel),
  };
}

export function dictionaryCounts(code: string, data?: Dictionary | null, indexes?: IndexCounts[] | null) {
  const language = code.toLowerCase();
  const entries = data?.entries.find(row => row.language === language);
  const pronunciations = data?.varieties.filter(row => row.language === language) ?? [];
  const senses = data?.meanings.filter(row => row.language === language && !row.target) ?? [];
  const counts = indexes?.filter(row => row.language === language) ?? [];
  const guides = data?.guides[language];
  return {
    entries: entries?.entries ?? 0, lexemes: entries?.lexemes ?? 0,
    ipa: entries?.ipa ?? 0, forms: entries?.forms ?? 0,
    varieties: [...new Set(pronunciations.map(row => row.variety))].join(', '),
    onDemand: data?.writers.includes(language),
    senses: senses.reduce((n, row) => n + row.senses, 0),
    examples: senses.reduce((n, row) => n + row.examples, 0),
    levels: distribution(new Map(senses.map(row => [row.cefr ?? '?', row.senses]))),
    prefixes: guides?.prefixes ?? 0, suffixes: guides?.suffixes ?? 0, formations: guides?.words ?? 0,
    spellings: counts.reduce((n, row) => n + row.spellings, 0),
    mapped: counts.reduce((n, row) => n + row.mapped, 0),
    suggestions: counts.reduce((n, row) => n + row.suggestions, 0),
    reviewed: counts.reduce((n, row) => n + row.reviewed, 0),
  };
}

export interface Pair {
  glosses: number;
  notes: number;
  total: number;
}

// Each source sense is eligible once for every target except its own language.
export function translations(rows: Meaning[], level: string) {
  const totals = new Map<string, number>();
  const pairs = new Map<string, Pair>();
  const incoming = new Map<string, Pair & {sources: string[]}>();
  let total = 0;
  for (const row of rows) {
    if (level && (level === 'A1–B1' ? !levels.slice(0, 3).includes(row.cefr ?? '') : row.cefr !== level)) continue;
    const from = row.language.toUpperCase();
    const to = row.target?.toUpperCase();
    if (!to) {
      totals.set(from, (totals.get(from) ?? 0) + row.senses);
      total += row.senses;
    } else if (from !== to) {
      const key = from + ':' + to;
      const pair = pairs.get(key) ?? {glosses: 0, notes: 0, total: 0};
      pair.glosses += row.senses;
      pair.notes += row.notes;
      pairs.set(key, pair);
    }
  }
  for (const [key, pair] of pairs) {
    const [from, to] = key.split(':');
    pair.total = totals.get(from) ?? 0;
    const counts = incoming.get(to) ?? {glosses: 0, notes: 0, total: total - (totals.get(to) ?? 0), sources: [] as string[]};
    counts.glosses += pair.glosses;
    counts.notes += pair.notes;
    if (pair.glosses) counts.sources.push(from);
    incoming.set(to, counts);
  }
  return {totals, pairs, incoming, total};
}
