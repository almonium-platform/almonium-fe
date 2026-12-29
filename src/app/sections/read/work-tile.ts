import {CEFRLevel} from '../../models/userinfo.model';
import {LanguageCode} from '../../models/language.enum';
import {Book, levelLabel, ratedLevel, sampleLabel} from './book.model';
import {editionKind, editionKindLabel} from './edition-kind';

/**
 * One tile per work (G14). The list endpoint stays flat and per edition; the client groups editions by work after
 * the filter has run, so a filter never hides a work that has an edition passing it. The tile shows one edition's
 * title, level and progress, and that edition is what it opens. A work is one tile whatever languages it is read
 * in: a visitor browsing every language used to meet Amok five times in a row.
 */
export interface WorkTile {
  /** The work. */
  key: string;
  edition: Book;
  /** The editions in the language of the one the tile opens: what its level line speaks of. */
  editions: Book[];
  /** The other languages the work passed the filter in, the fullest shelf first; empty on a one-language shelf. */
  alsoIn: LanguageCode[];
}

/** What decides which edition a tile opens, in the order the spec lists them. */
export interface TilePreferences {
  /** Rank of recently opened editions by slug, lower is more recent; anything absent was never opened. */
  lastOpenedRank: ReadonlyMap<string, number>;
  /** The reader's self-reported level in the shelf's language; null for a guest. */
  selfLevel: CEFRLevel | null;
  /** A guest has no level and no history to speak for them: the original, otherwise the lowest. */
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

export function groupIntoWorks(books: readonly Book[], preferences: TilePreferences): WorkTile[] {
  const groups = new Map<string, Book[]>();
  const shelfSize = new Map<LanguageCode, number>();
  for (const book of books) {
    const editions = groups.get(book.workSlug);
    if (editions) editions.push(book);
    else groups.set(book.workSlug, [book]);
    shelfSize.set(book.language, (shelfSize.get(book.language) ?? 0) + 1);
  }
  return [...groups].map(([key, all]) => {
    const edition = pickTileEdition(all, preferences);
    const alsoIn = [...new Set(all.map(book => book.language))]
      .filter(language => language !== edition.language)
      .sort((a, b) => shelfSize.get(b)! - shelfSize.get(a)! || a.localeCompare(b));
    return {key, edition, editions: all.filter(book => book.language === edition.language), alsoIn};
  });
}

/**
 * Which edition a tile opens: the edition the reader last opened; the closest level at or below their
 * self-reported level; the lowest level. A guest gets the original, or the lowest. Whoever narrows the shelf to
 * one kind of text has already decided: only editions of that kind reach here.
 */
export function pickTileEdition(editions: readonly Book[], preferences: TilePreferences): Book {
  if (editions.length === 1) return editions[0];
  const byLevel = [...editions].sort((a, b) => editionRank(a) - editionRank(b) || originalsFirst(a, b));
  const lowest = byLevel[0];

  if (preferences.guest) {
    return byLevel.find(edition => editionKind(edition.editionType) === 'original') ?? lowest;
  }
  const opened = byLevel
    .filter(edition => preferences.lastOpenedRank.has(edition.editionSlug))
    .sort((a, b) => preferences.lastOpenedRank.get(a.editionSlug)! - preferences.lastOpenedRank.get(b.editionSlug)!);
  if (opened.length > 0) return opened[0];

  const self = levelRank(preferences.selfLevel);
  if (self > 0) {
    const atOrBelow = byLevel.filter(edition => editionRank(edition) <= self);
    // a whole book before the first chapter of one, where both can be read
    const whole = atOrBelow.filter(edition => !edition.sample);
    if (whole.length > 0) return whole[whole.length - 1];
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
    ? [[editionKindLabel(edition.editionType, edition.literaryRegister), edition.cefrLevel].filter(Boolean).join(' '), sampleLabel(edition)]
      .filter(Boolean).join(', ')
    : levelLabel(edition));
  return [...new Set(labels)].join(' · ');
}

/**
 * The levels the work reaches on this shelf, as one short word for a card: "B2", or "B1–C1" from the easiest to the
 * hardest. Null when nobody has judged any of its editions. A first chapter promises no level of the book, unless
 * there is nothing else.
 */
export function tileLevelRange(editions: readonly Book[]): string | null {
  const whole = editions.filter(edition => !edition.sample);
  const levels = [...new Set((whole.length > 0 ? whole : editions).map(ratedLevel).filter(level => level !== null))]
    .sort((a, b) => levelRank(a) - levelRank(b));
  if (levels.length === 0) return null;
  return levels.length === 1 ? levels[0] : `${levels[0]}–${levels[levels.length - 1]}`;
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
