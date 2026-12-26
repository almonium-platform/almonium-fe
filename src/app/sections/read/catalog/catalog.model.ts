import {
  expectArray,
  expectBoolean,
  expectEnum,
  expectNullableNumber,
  expectNumber,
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
  /**
   * Set only when the search unfolded this work's whole series, in reading order, because two or more of its works
   * matched: the run of hits sharing it is shown as one entry.
   */
  series: CatalogSeries | null;
}

/** A series the search unfolded: its Wikidata id, name, this work's place as Wikidata writes it, and its size. */
export interface CatalogSeries {
  id: string;
  title: string;
  position: string | null;
  size: number;
}

function parseCatalogSeries(value: unknown, path: string): CatalogSeries | null {
  if (value === undefined || value === null) return null;
  const data = expectRecord(value, path);
  return {
    id: expectString(data['id'], `${path}.id`),
    title: expectString(data['title'], `${path}.title`),
    position: expectNullableString(data['position'], `${path}.position`),
    size: expectNumber(data['size'], `${path}.size`),
  };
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
    series: parseCatalogSeries(data['series'], `${path}.series`),
  };
}

export function parseCatalogHits(value: unknown): CatalogHit[] {
  return expectArray(value, 'hits').map((hit, index) => parseCatalogHit(hit, `hits[${index}]`));
}

/** One entry under the shelf: a single work, or a series folded into one entry that opens onto its works. */
export type CatalogEntry =
  | {kind: 'work'; hit: CatalogHit}
  | {kind: 'series'; id: string; title: string; author: string | null; hits: CatalogHit[]};

/** What the "Not on the shelf yet" section shows for one search. */
export interface CatalogResultsPlan {
  /** The best hit, when it is a single work under copyright: one plain card above the entries. */
  copyright: CatalogHit | null;
  /**
   * Everything else in the catalogue's order. A single work is left out when the shelf grid above already shows it;
   * a series keeps all its works, the ones on the shelf included, so it reads complete.
   */
  entries: CatalogEntry[];
}

/**
 * Sorts the catalogue's answer into the section. A run of hits sharing a series becomes one series entry. The best
 * hit, when it is a single work under copyright, gets the card with the private import, because the reader most
 * likely meant it; any other book under copyright stays a row with its chip.
 */
export function planCatalogResults(hits: readonly CatalogHit[]): CatalogResultsPlan {
  const entries: CatalogEntry[] = [];
  for (const hit of hits) {
    const last = entries[entries.length - 1];
    if (hit.series && last?.kind === 'series' && last.id === hit.series.id) {
      last.hits.push(hit);
    } else if (hit.series) {
      entries.push({kind: 'series', id: hit.series.id, title: hit.series.title, author: hit.author, hits: [hit]});
    } else {
      entries.push({kind: 'work', hit});
    }
  }
  const first = entries[0];
  const copyright = first?.kind === 'work' && first.hit.state === 'UNDER_COPYRIGHT' ? first.hit : null;
  return {
    copyright,
    entries: entries
      .map(entry => entry.kind === 'series' && entry.hits.length === 1 ? {kind: 'work' as const, hit: entry.hits[0]} : entry)
      .filter(entry => entry.kind === 'series' || (entry.hit !== copyright && entry.hit.state !== 'ON_SHELF'))
      .map(entry => entry.kind === 'series' ? {...entry, author: sharedAuthor(entry.hits)} : entry),
  };
}

/** The author every work of a series shares, or null when they differ. */
function sharedAuthor(hits: readonly CatalogHit[]): string | null {
  const authors = new Set(hits.map(hit => hit.author));
  return authors.size === 1 ? hits[0].author : null;
}

/** "3" for a whole-number place in a series; null for "0.5" or none, which a reader would not count by. */
export function seriesPlace(hit: Pick<CatalogHit, 'series'>): string | null {
  const position = hit.series?.position ?? null;
  return position !== null && /^\d{1,4}$/.test(position) ? position : null;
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
    case 'UKRLIB': return 'UkrLib';
    case 'ILIBRARY': return 'ilibrary.ru';
    case 'BEQ': return 'Bibliothèque électronique du Québec';
    case 'ELG': return 'Ebooks libres et gratuits';
    default: return kind;
  }
}


/** A shelf book as a small tile under a work's page shows it; the level is not shown while it is provisional. */
export interface ShelfBook {
  editionSlug: string;
  workSlug: string;
  title: string;
  author: string;
  cefrLevel: string | null;
  levelProvisional: boolean;
  coverUrl: string | null;
}

/**
 * What the page of a work that is not on the shelf shows (W15 under copyright, W16 wantable, W17 with a date, W19
 * when its text can be fetched at once): the catalogue's answer, the work's place in the queue, and the shelf's
 * books by the same author.
 */
export interface WorkPage {
  work: CatalogHit;
  /** The shelf book to open instead, when the work is on the shelf and readable here. */
  editionSlug: string | null;
  /** The work's place among wanted works in the reading language; null when nobody wants it yet. */
  rank: number | null;
  /** How many of the four stages are done when the work is being prepared; null otherwise. */
  stagesDone: number | null;
  beingPrepared: boolean;
  /** A free text of the original can be fetched while the reader waits (W19). */
  openable: boolean;
  /** The catalogue has no year of publication, so nothing can be said yet about its rights. */
  yearUnknown: boolean;
  meanwhile: ShelfBook[];
}

export function parseWorkPage(value: unknown): WorkPage {
  const data = expectRecord(value, 'workPage');
  return {
    work: parseCatalogHit(data['work'], 'workPage.work'),
    editionSlug: expectNullableString(data['editionSlug'], 'workPage.editionSlug'),
    rank: expectNullableNumber(data['rank'], 'workPage.rank'),
    stagesDone: expectNullableNumber(data['stagesDone'], 'workPage.stagesDone'),
    beingPrepared: expectBoolean(data['beingPrepared'], 'workPage.beingPrepared'),
    openable: expectBoolean(data['openable'], 'workPage.openable'),
    yearUnknown: expectBoolean(data['yearUnknown'], 'workPage.yearUnknown'),
    meanwhile: expectArray(data['meanwhile'], 'workPage.meanwhile').map((item, index) => {
      const book = expectRecord(item, `workPage.meanwhile[${index}]`);
      return {
        editionSlug: expectString(book['editionSlug'], `workPage.meanwhile[${index}].editionSlug`),
        workSlug: expectString(book['workSlug'], `workPage.meanwhile[${index}].workSlug`),
        title: expectString(book['title'], `workPage.meanwhile[${index}].title`),
        author: expectString(book['author'], `workPage.meanwhile[${index}].author`),
        cefrLevel: expectNullableString(book['cefrLevel'], `workPage.meanwhile[${index}].cefrLevel`),
        levelProvisional: book['levelProvisional'] === true,
        coverUrl: expectNullableString(book['coverUrl'], `workPage.meanwhile[${index}].coverUrl`),
      };
    }),
  };
}

/** The libraries whose files the processor fetches while a reader waits; a text from elsewhere can only be wanted. */
const FETCHED_LIBRARIES: ReadonlySet<string> = new Set(['GUTENBERG', 'STANDARD_EBOOKS', 'WOLNE_LEKTURY', 'ELTEC', 'UKRLIB', 'ILIBRARY', 'WIKISOURCE']);

/**
 * Whether a search row may offer "Add to the shelf" (W10): a wantable work with a known year and a free text of the
 * original in a library the processor fetches. The server decides at the tap; this only keeps a button that would
 * be refused off the row.
 */
export function addable(hit: Pick<CatalogHit, 'state' | 'year'>, sources: readonly SourceOption[]): boolean {
  return hit.state === 'WANTABLE' && hit.year !== null
    && sources.some(source => source.status === 'FREE' && !source.translation && FETCHED_LIBRARIES.has(source.kind));
}

/**
 * The works one author has freeing up on a date (W3). Everyone in one batch died in the same year, so the batch
 * reads by author: three or more works are a group under the name, two are one row naming both, one is a plain row.
 */
export interface AuthorBatch {
  /** The author as the catalogue writes them, or the work's id for a work with no author on record. */
  key: string;
  author: string | null;
  /** The last word of the name, for "Show 5 more by Brecht". */
  surname: string;
  /** The author's works, the most wanted first, then by title. */
  works: CatalogHit[];
}

/** How many of a large group's titles show before "Show N more by …". */
export const BATCH_PREVIEW = 3;

function authorOf(hit: Pick<CatalogHit, 'author'>): string | null {
  const name = hit.author?.trim();
  return name === undefined || name === '' ? null : name;
}

/** The batch by author: authors with the most wanters first, then by surname. */
export function authorBatches(hits: readonly CatalogHit[]): AuthorBatch[] {
  const byAuthor = new Map<string, CatalogHit[]>();
  for (const hit of hits) {
    // a blank author is no author: the work then stands alone under its own id
    const key = authorOf(hit) ?? hit.id;
    const works = byAuthor.get(key);
    if (works) works.push(hit);
    else byAuthor.set(key, [hit]);
  }
  const wanters = (works: readonly CatalogHit[]) => works.reduce((sum, hit) => sum + (hit.readers ?? 0), 0);
  return [...byAuthor].map(([key, works]) => {
    const author = authorOf(works[0]);
    return {
      key,
      author,
      surname: author ? author.slice(author.lastIndexOf(' ') + 1) : '',
      // the most wanted first; titles nobody has asked about yet in the order they were written
      works: [...works].sort((a, b) => (b.readers ?? 0) - (a.readers ?? 0) || (a.year ?? 0) - (b.year ?? 0) || a.title.localeCompare(b.title)),
    };
  }).sort((a, b) => wanters(b.works) - wanters(a.works) || a.surname.localeCompare(b.surname) || a.key.localeCompare(b.key));
}
