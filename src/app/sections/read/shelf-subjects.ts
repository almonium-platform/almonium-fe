import {Book} from './book.model';

/**
 * What a book is about, read off its subject codes.
 *
 * The codes are Thema's, the subject list EDItEUR publishes for the book trade (https://www.editeur.org/151/Thema),
 * and the server sends them as it was given them. A code is read by its beginning: `FF` is crime and mystery and
 * `FFC` the classic ones under it, so a shelf name that lists `FF` takes both. The names here are the shelf's own,
 * each for the codes it gathers; they are not the list's headings.
 */
export interface SubjectGroup {
  key: string;
  label: string;
  /** The beginnings of the codes gathered under the name. */
  codes: readonly string[];
}

/** What kind of book it is, and how it is written: the names a reader looks for a book under. */
export const GENRES: readonly SubjectGroup[] = [
  {key: 'adventure', label: $localize`Adventure`, codes: ['FJ', 'YFC']},
  {key: 'crime', label: $localize`Crime & mystery`, codes: ['FF', 'YFCF', 'YFCG']},
  {key: 'thriller', label: $localize`Thrillers`, codes: ['FH', 'YFCB']},
  {key: 'horror', label: $localize`Horror & ghost stories`, codes: ['FK', 'YFD']},
  {key: 'science-fiction', label: $localize`Science fiction`, codes: ['FL', 'FDB', 'FDK', 'YFG', 'YFE']},
  {key: 'fantasy', label: $localize`Fantasy`, codes: ['FM', 'YFH', 'YFF']},
  {key: 'tales', label: $localize`Fairy tales & myths`, codes: ['FN', 'YFJ']},
  {key: 'romance', label: $localize`Romance`, codes: ['FR', 'YFMR']},
  {key: 'historical', label: $localize`Historical`, codes: ['FV', 'FJH', 'FFH', 'FRH', 'FMH', 'YFT', 'YFHH']},
  {key: 'humour', label: $localize`Humour & satire`, codes: ['FU', 'FFK', 'FMK', 'FRB', 'YFQ', 'YFHK', 'DDL']},
  {key: 'family', label: $localize`Family stories`, codes: ['FS', 'FT', 'YFN']},
  {key: 'war', label: $localize`War stories`, codes: ['FJM', 'YFCW']},
  {key: 'sea', label: $localize`Sea stories`, codes: ['FJN']},
  {key: 'philosophical', label: $localize`Philosophical`, codes: ['FDV']},
  {key: 'biographical', label: $localize`Biographical`, codes: ['FC', 'YFX']},
  {key: 'literary', label: $localize`Literary fiction`, codes: ['FB']},
  {key: 'children', label: $localize`For children`, codes: ['Y']},
  {key: 'poetry', label: $localize`Poetry`, codes: ['DC', 'YDP', 'FYE', 'YFV']},
  {key: 'plays', label: $localize`Plays`, codes: ['DD']},
  {key: 'ancient', label: $localize`Ancient & medieval`, codes: ['DB']},
  {key: 'memoirs', label: $localize`Memoirs & essays`, codes: ['DN']},
  {key: 'short-stories', label: $localize`Short stories`, codes: ['FYB', 'YFU']},
  {key: 'novellas', label: $localize`Novellas`, codes: ['FYC']},
  {key: 'letters', label: $localize`Letters & diaries`, codes: ['FYD', 'YFZD']},
  {key: 'gothic', label: $localize`Gothic`, codes: ['FYL']},
  {key: 'true-events', label: $localize`Based on real events`, codes: ['FYP', 'YFY']},
];

/** What a story turns on. */
export const THEMES: readonly SubjectGroup[] = [
  {key: 'love', label: $localize`Love`, codes: ['FXD']},
  {key: 'society', label: $localize`Society`, codes: ['FXS', 'FXT']},
  {key: 'inner-life', label: $localize`Inner life`, codes: ['FXM']},
  {key: 'coming-of-age', label: $localize`Growing up`, codes: ['FXB']},
  {key: 'death', label: $localize`Death & grief`, codes: ['FXL']},
  {key: 'identity', label: $localize`Identity`, codes: ['FXN']},
  {key: 'politics', label: $localize`Politics & money`, codes: ['FXP']},
  {key: 'war', label: $localize`War`, codes: ['FXF']},
  {key: 'journeys', label: $localize`Journeys`, codes: ['FXV']},
  {key: 'nature', label: $localize`Nature & animals`, codes: ['FXE']},
  {key: 'place', label: $localize`A sense of place`, codes: ['FXR']},
  {key: 'exile', label: $localize`Exile & migration`, codes: ['FXQ']},
  {key: 'school', label: $localize`School`, codes: ['FXH', 'YFS']},
  {key: 'illness', label: $localize`Health & illness`, codes: ['FXK']},
  {key: 'science', label: $localize`Science`, codes: ['FXJ']},
  {key: 'books', label: $localize`Books`, codes: ['FXC']},
  {key: 'food', label: $localize`Food`, codes: ['FXG']},
];

/** When a story is set, by century. */
export const PERIODS: readonly SubjectGroup[] = [
  {key: 'before-1500', label: $localize`Before 1500`, codes: ['3B', '3C', '3K']},
  {key: '16th', label: $localize`16th century`, codes: ['3MD']},
  {key: '17th', label: $localize`17th century`, codes: ['3MG']},
  {key: '18th', label: $localize`18th century`, codes: ['3ML']},
  {key: '19th', label: $localize`19th century`, codes: ['3MN']},
  {key: '20th', label: $localize`20th century`, codes: ['3MP']},
  {key: 'future', label: $localize`The future`, codes: ['3MR', '3P']},
];

/**
 * The place codes that are countries, with the country's ISO code. A place inside a country carries that code in
 * its own (`1DDU-GB-ESL` is London); the country itself, given alone, does not, and is looked up here.
 */
const COUNTRIES: Readonly<Record<string, string>> = {
  '1DDB': 'BE', '1DDF': 'FR', '1DDN': 'NL', '1DDR': 'IE', '1DDU': 'GB', '1DFA': 'AT', '1DFG': 'DE', '1DFH': 'CH',
  '1DNC': 'IS', '1DND': 'DK', '1DNDF': 'FO', '1DNF': 'FI', '1DNN': 'NO', '1DNS': 'SE', '1DSE': 'ES', '1DSM': 'MT',
  '1DSP': 'PT', '1DST': 'IT', '1DTA': 'RU', '1DTB': 'BY', '1DTD': 'LV', '1DTE': 'EE', '1DTF': 'LT', '1DTG': 'GE',
  '1DTH': 'HU', '1DTJ': 'CZ', '1DTK': 'SK', '1DTN': 'UA', '1DTP': 'PL', '1DTT': 'TR', '1DTV': 'AM', '1DTX': 'AZ',
  '1DXA': 'AL', '1DXB': 'BG', '1DXC': 'HR', '1DXD': 'MK', '1DXG': 'GR', '1DXH': 'BA', '1DXN': 'ME', '1DXR': 'RO',
  '1DXS': 'RS', '1DXV': 'SI', '1DXY': 'CY', '1FBH': 'IL', '1FBJ': 'JO', '1FBL': 'LB', '1FBN': 'IR', '1FBP': 'PS',
  '1FBQ': 'IQ', '1FBS': 'SY', '1FBXS': 'SA', '1FBXU': 'AE', '1FCA': 'AF', '1FCK': 'KG', '1FKA': 'IN', '1FKB': 'BD',
  '1FKN': 'NP', '1FKP': 'PK', '1FKS': 'LK', '1FMC': 'KH', '1FMM': 'MY', '1FMN': 'ID', '1FMP': 'PH', '1FMT': 'TH',
  '1FMV': 'VN', '1FPC': 'CN', '1FPJ': 'JP', '1FPKS': 'KR', '1HBA': 'DZ', '1HBE': 'EG', '1HBL': 'LY', '1HBM': 'MA',
  '1HBS': 'SD', '1HBT': 'TN', '1HFDH': 'GH', '1HFDL': 'LR', '1HFDM': 'ML', '1HFDN': 'NG', '1HFDS': 'SN',
  '1HFDU': 'GN', '1HFDY': 'CI', '1HFGA': 'ET', '1HFGK': 'KE', '1HFGR': 'RW', '1HFGT': 'TZ', '1HFGU': 'UG',
  '1HFJC': 'CG', '1HFJZ': 'CD', '1HFMB': 'BW', '1HFMQ': 'MZ', '1HFMS': 'ZA', '1HFMW': 'ZW', '1HFMZ': 'ZM',
  '1HSU': 'MU', '1KBB': 'US', '1KBC': 'CA', '1KJC': 'CU', '1KJD': 'DO', '1KJH': 'HT', '1KJP': 'PR', '1KJWB': 'BS',
  '1KJWJ': 'JM', '1KJWWT': 'TT', '1KLCG': 'GT', '1KLCH': 'HN', '1KLCM': 'MX', '1KLCN': 'NI', '1KLCP': 'PA',
  '1KLCR': 'CR', '1KLCS': 'SV', '1KLSA': 'AR', '1KLSB': 'BR', '1KLSC': 'CO', '1KLSE': 'EC', '1KLSG': 'GY',
  '1KLSH': 'CL', '1KLSL': 'BO', '1KLSP': 'PY', '1KLSR': 'PE', '1KLSS': 'SR', '1KLSU': 'UY', '1KLSV': 'VE',
  '1MBF': 'AU', '1MBN': 'NZ', '1MTNG': 'GL', '1MTS': 'AQ',
};

/**
 * Europe's rivers, mountains and coasts (`1DZ…`) lie across countries, and the list gives one a country only where
 * a national group named a stretch of its own: `1DZT-DE-E` is the Rhineland, added by Germany's. There the part
 * after the dash is the country. Elsewhere it is not relied on: it says who added the code, and Martinique is
 * under France's.
 */
const NAMED_BY_ITS_COUNTRY = /^1DZ[A-Z]*-([A-Z]{2})-/;
/** Codes of groups that are not one country, and the one that is not written as the country is. */
const GROUPS: Readonly<Record<string, string | null>> = {XA: null, AA: null, UK: 'GB'};

/** A story set off the Earth is found under one name: no country has it. */
export const SPACE = 'space';

/**
 * Where a place code is: a country's ISO code, `space`, or null for a place no country holds (a sea, a continent,
 * a state that is gone).
 */
export function placeOf(code: string): string | null {
  if (!code.startsWith('1')) return null;
  if (code.startsWith('1Z')) return SPACE;
  const [base] = code.split('-');
  for (let length = base.length; length >= 4; length--) {
    const country = COUNTRIES[base.slice(0, length)];
    if (country) return country;
  }
  const named = NAMED_BY_ITS_COUNTRY.exec(code)?.[1];
  if (named) return named in GROUPS ? GROUPS[named] : named;
  return null;
}

export function inGroup(subjects: readonly string[] | undefined, group: SubjectGroup): boolean {
  return !!subjects?.some(code => group.codes.some(start => code.startsWith(start)));
}

export interface SubjectCount {
  key: string;
  label: string;
  /** How many works on the shelf are found under the name. */
  works: number;
}

/** The names of `groups` that have a book on the shelf, with the works under each, the fullest first. */
export function subjectCounts(books: readonly Book[], groups: readonly SubjectGroup[]): SubjectCount[] {
  return groups
    .map(group => ({
      key: group.key,
      label: group.label,
      works: new Set(books.filter(book => inGroup(book.subjects, group)).map(book => book.workSlug)).size,
    }))
    .filter(count => count.works > 0)
    .sort((a, b) => b.works - a.works || a.label.localeCompare(b.label));
}

/** The places the shelf's stories are set in, with the works in each, the fullest first. */
export function placeCounts(books: readonly Book[], nameOf: (place: string) => string): SubjectCount[] {
  const works = new Map<string, Set<string>>();
  for (const book of books) {
    for (const code of book.subjects ?? []) {
      const place = placeOf(code);
      if (!place) continue;
      const slugs = works.get(place);
      if (slugs) slugs.add(book.workSlug);
      else works.set(place, new Set([book.workSlug]));
    }
  }
  return [...works]
    .map(([key, slugs]) => ({key, label: nameOf(key), works: slugs.size}))
    .sort((a, b) => b.works - a.works || a.label.localeCompare(b.label));
}

/** A country's name in the interface language; the name for stories set off the Earth is the shelf's own. */
export function placeName(place: string, locale = document.documentElement.lang || 'en'): string {
  if (place === SPACE) return $localize`Outer space`;
  try {
    return new Intl.DisplayNames([locale, 'en'], {type: 'region'}).of(place) ?? place;
  } catch {
    return place;
  }
}

export interface SubjectChoice {
  genre: string | null;
  theme: string | null;
  /** A country's ISO code, or `space`. */
  place: string | null;
  period: string | null;
}

function find(groups: readonly SubjectGroup[], key: string): SubjectGroup | undefined {
  return groups.find(group => group.key === key);
}

/** Whether a book is under every name chosen. A name this client does not know narrows nothing. */
export function about(subjects: readonly string[] | undefined, choice: SubjectChoice): boolean {
  for (const [key, groups] of [[choice.genre, GENRES], [choice.theme, THEMES], [choice.period, PERIODS]] as const) {
    const group = key ? find(groups, key) : undefined;
    if (group && !inGroup(subjects, group)) return false;
  }
  return !choice.place || !!subjects?.some(code => placeOf(code) === choice.place);
}

const words = new WeakMap<readonly string[], string>();

/**
 * The shelf's names for what a book is about, in lower case, for the search box: typing "horror" or "france"
 * finds the books under those names.
 */
export function subjectWords(subjects: readonly string[] | undefined): string {
  if (!subjects?.length) return '';
  let known = words.get(subjects);
  if (known === undefined) {
    const places = new Set(subjects.map(placeOf).filter((place): place is string => !!place));
    known = [
      ...[...GENRES, ...THEMES, ...PERIODS].filter(group => inGroup(subjects, group)).map(group => group.label),
      ...[...places].map(place => placeName(place)),
    ].join(' · ').toLowerCase();
    words.set(subjects, known);
  }
  return known;
}
