import {CEFRLevel} from '../../models/userinfo.model';
import {LanguageCode} from '../../models/language.enum';
import {Book, levelLabel, ratedLevel} from './book.model';
import {editionKind, editionKindLabel} from './edition-kind';

/**
 * One tile per work (G14). The list endpoint stays flat and per edition; the client groups editions by
 * workSlug after the filter has run, so a level filter never hides a work that has an edition at that level.
 * The tile shows one edition's title, level and progress, and that edition is what it opens.
 */
export interface WorkTile {
  /** The work and its language: a work is one tile per shelf, and a shelf is per language. */
  key: string;
  edition: Book;
  editions: Book[];
}

/** What decides which edition a tile opens, in the order the spec lists them. */
export interface TilePreferences {
  /** The level filter, when one is set: the tile then opens the edition at that level. */
  levelFilter: CEFRLevel | null;
  /** Rank of recently opened editions by slug, lower is more recent; anything absent was never opened. */
  lastOpenedRank: ReadonlyMap<string, number>;
  /** The reader's self-reported level in the shelf's language; null for a guest. */
  selfLevel: CEFRLevel | null;
  /** A guest has no level, no history and no filter to speak for them: the original, otherwise the lowest. */
  guest: boolean;
}

const LEVEL_RANK: Record<string, number> = {A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6};

export function levelRank(level: string | null | undefined): number {
  return LEVEL_RANK[level ?? ''] ?? 0;
}

/** Where an unrated book sorts among levels: after every rated one, since we cannot say it fits (W21). */
const UNRATED = 99;

/** An edition's level for ordering: its judged level, or last when nobody has judged it. */
function editionRank(edition: Pick<Book, 'cefrLevel' | 'levelProvisional'>): number {
  const level = ratedLevel(edition);
  return level ? levelRank(level) : UNRATED;
}

export function workKey(book: Pick<Book, 'workSlug' | 'language'>): string {
  return `${book.workSlug}|${book.language}`;
}

export function groupIntoWorks(books: readonly Book[], preferences: TilePreferences): WorkTile[] {
  const groups = new Map<string, Book[]>();
  for (const book of books) {
    const key = workKey(book);
    const editions = groups.get(key);
    if (editions) editions.push(book);
    else groups.set(key, [book]);
  }
  return [...groups].map(([key, editions]) => ({key, editions, edition: pickTileEdition(editions, preferences)}));
}

/**
 * Which edition a tile opens: the level filter if one is set; the edition the reader last opened; the closest
 * level at or below their self-reported level; the lowest level. A guest gets the original, or the lowest.
 */
export function pickTileEdition(editions: readonly Book[], preferences: TilePreferences): Book {
  if (editions.length === 1) return editions[0];
  const byLevel = [...editions].sort((a, b) => editionRank(a) - editionRank(b) || originalsFirst(a, b));
  const lowest = byLevel[0];

  if (preferences.guest) {
    return byLevel.find(edition => editionKind(edition.editionType) === 'original') ?? lowest;
  }
  if (preferences.levelFilter) {
    const filtered = byLevel.find(edition => ratedLevel(edition) === preferences.levelFilter);
    if (filtered) return filtered;
  }
  const opened = byLevel
    .filter(edition => preferences.lastOpenedRank.has(edition.editionSlug))
    .sort((a, b) => preferences.lastOpenedRank.get(a.editionSlug)! - preferences.lastOpenedRank.get(b.editionSlug)!);
  if (opened.length > 0) return opened[0];

  const self = levelRank(preferences.selfLevel);
  if (self > 0) {
    const atOrBelow = byLevel.filter(edition => editionRank(edition) <= self);
    if (atOrBelow.length > 0) return atOrBelow[atOrBelow.length - 1];
  }
  return lowest;
}

/**
 * What a tile says the work reaches (decision 13): the editions it actually has on this shelf, kind by kind,
 * "Original C1 · Adapted B2". No level is promised that no edition reaches; the original comes first, then the
 * rest from the easiest up. Two editions of one kind at one level read once.
 */
export function tileEditionsLabel(editions: readonly Book[]): string {
  const sorted = [...editions].sort(
    (a, b) => kindOrder(a) - kindOrder(b) || editionRank(a) - editionRank(b),
  );
  // a book nobody has judged reads "Not rated" alone: its kind adds nothing a reader can use yet
  const labels = sorted.map(edition => ratedLevel(edition)
    ? [editionKindLabel(edition.editionType, edition.literaryRegister), edition.cefrLevel].filter(Boolean).join(' ')
    : levelLabel(edition));
  return [...new Set(labels)].join(' · ');
}

function kindOrder(edition: Pick<Book, 'editionType' | 'isTranslation'>): number {
  switch (editionKind(edition.editionType)) {
    case 'original': return 0;
    case 'adapted': return 1;
    case 'translation': return 2;
    default: return edition.isTranslation ? 2 : 1;
  }
}

/** When sort keys tie, originals come before translations (G17). */
export function originalsFirst(a: Pick<Book, 'isTranslation'>, b: Pick<Book, 'isTranslation'>): number {
  return Number(a.isTranslation) - Number(b.isTranslation);
}

/**
 * The library's default order when the reader has a level in the shelf's language: books at that level, then one
 * level up, then one down, then the rest from the nearest level outward, and books in any other language after all
 * of those. Inside a band the shortest comes first, because a finished book is the point; then originals, then title.
 */
export function recommendedOrder(selfLevel: CEFRLevel, language: LanguageCode | null): (a: Book, b: Book) => number {
  const self = levelRank(selfLevel);
  const band = (book: Book): number => {
    if (language && book.language !== language) return 100;
    // never matched to the reader's level until rated: after the rated books of the language
    if (!ratedLevel(book)) return 50;
    const distance = levelRank(book.cefrLevel) - self;
    if (distance === 0) return 0;
    if (distance === 1) return 1;
    if (distance === -1) return 2;
    return 2 + Math.abs(distance);
  };
  return (a, b) => band(a) - band(b) || a.wordCount - b.wordCount || originalsFirst(a, b) || byTitle(a, b);
}

/** A reader without a level gets the alphabet, and the select says so. */
export function byTitle(a: Pick<Book, 'title'>, b: Pick<Book, 'title'>): number {
  return a.title.localeCompare(b.title);
}
