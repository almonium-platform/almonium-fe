import {
  expectArray,
  expectBoolean,
  expectEnum,
  expectNullableNumber,
  expectNullableString,
  expectRecord,
  expectString,
} from '../../../shared/runtime-validation';

/**
 * What the reader can do with a catalogue work (W1, W2): open it from the shelf, learn the shelf has it but not
 * for their country, want it, or learn it is still under copyright.
 */
export const CATALOG_STATES = ['ON_SHELF', 'NOT_IN_YOUR_COUNTRY', 'WANTABLE', 'UNDER_COPYRIGHT'] as const;
export type CatalogState = typeof CATALOG_STATES[number];

/** One notable book from the catalogue search: metadata only, never a text. */
export interface CatalogHit {
  id: string;
  title: string;
  originalTitle: string | null;
  originalLanguage: string | null;
  author: string | null;
  year: number | null;
  state: CatalogState;
  /** The shelf work it is linked to, when there is one. */
  workSlug: string | null;
  /**
   * Set only when exact: the year it becomes free where we make books, from 1 January (UNDER_COPYRIGHT), or the year
   * it became free (WANTABLE); null when unknown or only a lower bound.
   */
  freeFrom: number | null;
  /** Distinct members wanting it in the language searched for; null below three, or when no language was sent. */
  readers: number | null;
  /** Whether the signed-in viewer wants it in that language; always false for a guest. */
  wantedByMe: boolean;
  /** The reader's country as the server placed them, ISO 3166 alpha-2; null when it did not say. */
  readerCountry: string | null;
  /**
   * The year the reader can open it, from 1 January: free where we make books and in their own country, when both
   * are exact (W6). Null when unknown, and when it is already free.
   */
  readerFreeFrom: number | null;
  /** Up to three countries where it is already free, best known first (W6); empty unless under copyright. */
  freeIn: string[];
}

export function parseCatalogHit(value: unknown, path = 'hit'): CatalogHit {
  const data = expectRecord(value, path);
  return {
    id: expectString(data['id'], `${path}.id`),
    title: expectString(data['title'], `${path}.title`),
    originalTitle: expectNullableString(data['originalTitle'], `${path}.originalTitle`),
    originalLanguage: expectNullableString(data['originalLanguage'], `${path}.originalLanguage`),
    author: expectNullableString(data['author'], `${path}.author`),
    year: expectNullableNumber(data['year'], `${path}.year`),
    state: expectEnum(data['state'], CATALOG_STATES, `${path}.state`),
    workSlug: expectNullableString(data['workSlug'], `${path}.workSlug`),
    freeFrom: expectNullableNumber(data['freeFrom'], `${path}.freeFrom`),
    readers: expectNullableNumber(data['readers'], `${path}.readers`),
    wantedByMe: data['wantedByMe'] === undefined ? false : expectBoolean(data['wantedByMe'], `${path}.wantedByMe`),
    readerCountry: data['readerCountry'] === undefined ? null : expectNullableString(data['readerCountry'], `${path}.readerCountry`),
    readerFreeFrom: data['readerFreeFrom'] === undefined ? null : expectNullableNumber(data['readerFreeFrom'], `${path}.readerFreeFrom`),
    freeIn: data['freeIn'] === undefined ? [] : expectArray(data['freeIn'], `${path}.freeIn`).map((code, index) => expectString(code, `${path}.freeIn[${index}]`)),
  };
}

export function parseCatalogHits(value: unknown): CatalogHit[] {
  return expectArray(value, 'hits').map((hit, index) => parseCatalogHit(hit, `hits[${index}]`));
}

/** What the "Not on the shelf yet" section shows for one search. */
export interface CatalogResultsPlan {
  /** The best hit, when it is under copyright: one plain card above the rows. */
  copyright: CatalogHit | null;
  /**
   * Every other hit the shelf does not have, in the catalogue's order: works the reader can want, works not for
   * their country, and works under copyright, each with its own chip. The shelf grid already shows the rest.
   */
  rows: CatalogHit[];
}

/**
 * Sorts the catalogue's answer into the section. Books on the shelf are already in the grid above. The best hit,
 * when it is under copyright, gets the card with the private import, because the reader most likely meant it; any
 * other book under copyright stays a row with its chip, so a search for a series shows the whole series.
 */
export function planCatalogResults(hits: readonly CatalogHit[]): CatalogResultsPlan {
  const best = hits[0];
  const copyright = best?.state === 'UNDER_COPYRIGHT' ? best : null;
  return {
    copyright,
    rows: hits.filter(hit => hit !== copyright && hit.state !== 'ON_SHELF'),
  };
}

/** "author · year", whichever of the two is known. */
export function catalogMeta(hit: Pick<CatalogHit, 'author' | 'year'>): string {
  return [hit.author, hit.year === null ? null : String(hit.year)].filter(Boolean).join(' · ');
}

/** The catalogue folds accents and punctuation and needs two characters of what is left. */
export function isCatalogQuery(query: string): boolean {
  return query.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '').length >= 2;
}

/** Whether a work is free in one country this year, the year it frees up when exact, and the rule behind it (W7). */
export const RIGHTS_STATUSES = ['FREE', 'PROTECTED', 'UNKNOWN'] as const;
export type RightsStatus = typeof RIGHTS_STATUSES[number];

export interface CountryUnlock {
  /** ISO 3166 alpha-2. */
  country: string;
  status: RightsStatus;
  year: number | null;
  rule: string;
}

/** The unlock map's data for one work: every country, plus the reader's own place and day. */
export interface WorkUnlocks {
  id: string;
  title: string;
  author: string | null;
  year: number | null;
  readerCountry: string;
  readerFreeFrom: number | null;
  countries: CountryUnlock[];
}

export function parseWorkUnlocks(value: unknown): WorkUnlocks {
  const data = expectRecord(value, 'unlocks');
  return {
    id: expectString(data['id'], 'unlocks.id'),
    title: expectString(data['title'], 'unlocks.title'),
    author: expectNullableString(data['author'], 'unlocks.author'),
    year: expectNullableNumber(data['year'], 'unlocks.year'),
    readerCountry: expectString(data['readerCountry'], 'unlocks.readerCountry'),
    readerFreeFrom: expectNullableNumber(data['readerFreeFrom'], 'unlocks.readerFreeFrom'),
    countries: expectArray(data['countries'], 'unlocks.countries').map((item, index) => {
      const row = expectRecord(item, `unlocks.countries[${index}]`);
      return {
        country: expectString(row['country'], `unlocks.countries[${index}].country`),
        status: expectEnum(row['status'], RIGHTS_STATUSES, `unlocks.countries[${index}].status`),
        year: expectNullableNumber(row['year'], `unlocks.countries[${index}].year`),
        rule: expectString(row['rule'], `unlocks.countries[${index}].rule`),
      };
    }),
  };
}

/** Countries grouped by the year they free the work, soonest first; the ones with no year last (W7's list form). */
export interface UnlockYearGroup {
  year: number | null;
  countries: CountryUnlock[];
}

export function groupUnlocksByYear(unlocks: readonly CountryUnlock[]): UnlockYearGroup[] {
  const byYear = new Map<number | null, CountryUnlock[]>();
  for (const unlock of unlocks) {
    const key = unlock.status === 'UNKNOWN' ? null : unlock.year;
    byYear.set(key, [...(byYear.get(key) ?? []), unlock]);
  }
  return [...byYear.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a - b))
    .map(([year, countries]) => ({year, countries}));
}

/**
 * One library's text a wanted book can be made from (W1): where it comes from, in which language, whether the book
 * processor has checked its shape, and whether it is the default the want is made from. The download address is the
 * key a want names its choice by.
 */
export interface SourceOption {
  kind: string;
  language: string | null;
  label: string | null;
  translation: boolean;
  pageUrl: string;
  downloadUrl: string;
  status: RightsStatus;
  /** "ok", "suspect" or "unreadable" as the processor measured the file; null when never measured. */
  shape: string | null;
  preferred: boolean;
}

export function parseSourceOption(value: unknown, path = 'source'): SourceOption {
  const data = expectRecord(value, path);
  return {
    kind: expectString(data['kind'], `${path}.kind`),
    language: expectNullableString(data['language'], `${path}.language`),
    label: expectNullableString(data['label'], `${path}.label`),
    translation: expectBoolean(data['translation'], `${path}.translation`),
    pageUrl: expectString(data['pageUrl'], `${path}.pageUrl`),
    downloadUrl: expectString(data['downloadUrl'], `${path}.downloadUrl`),
    status: expectEnum(data['status'], RIGHTS_STATUSES, `${path}.status`),
    shape: data['shape'] === undefined ? null : expectNullableString(data['shape'], `${path}.shape`),
    preferred: expectBoolean(data['preferred'], `${path}.preferred`),
  };
}

export function parseSourceOptions(value: unknown): SourceOption[] {
  return expectArray(value, 'sources').map((source, index) => parseSourceOption(source, `sources[${index}]`));
}

/** The library's name as a reader knows it. */
export function sourceLibraryName(kind: string): string {
  switch (kind) {
    case 'GUTENBERG': return 'Project Gutenberg';
    case 'WIKISOURCE': return 'Wikisource';
    case 'STANDARD_EBOOKS': return 'Standard Ebooks';
    case 'WOLNE_LEKTURY': return 'Wolne Lektury';
    case 'ELTEC': return 'ELTeC';
    case 'BEQ': return 'Bibliothèque électronique du Québec';
    case 'ELG': return 'Ebooks libres et gratuits';
    default: return kind;
  }
}
