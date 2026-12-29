import {CEFRLevel} from '../../models/userinfo.model';
import {LanguageCode} from '../../models/language.enum';
import {Book} from './book.model';
import {TilePreferences, byTitle, groupIntoWorks, originalsFirst, pickTileEdition, recommendedOrder, tileEditionsLabel, tileLevelRange} from './work-tile';

function edition(overrides: Partial<Book>): Book {
  return {
    id: '01989f47-4c2a-7a10-9e5b-751983624a25',
    editionSlug: 'frankenstein-en-c1',
    workSlug: 'frankenstein',
    title: 'Frankenstein; or, The Modern Prometheus',
    author: 'Mary Shelley',
    description: '',
    hook: null,
    whyRead: null,
    publicationYear: 1818,
    coverUrl: null,
    wordCount: 77706,
    language: LanguageCode.EN,
    cefrLevel: CEFRLevel.C1,
    progressPercentage: null,
    currentChapter: null, place: null,
    chapterCount: null,
    isTranslation: false,
    hasParallelTranslation: true,
    hasTranslation: true,
    languageVariants: [],
    favorite: false,
    editionType: 'original',
    ...overrides,
  };
}

const original = edition({});
const adapted = edition({id: '01989f47-4c2a-7a10-9e5b-751983624a26', editionSlug: 'frankenstein-en-b2', cefrLevel: CEFRLevel.B2, editionType: 'adaptation'});
const modernised = edition({id: '01989f47-4c2a-7a10-9e5b-751983624a29', editionSlug: 'frankenstein-en-c1-modern', cefrLevel: CEFRLevel.C1, editionType: 'adaptation', literaryRegister: 'lightly modernised'});
const ukrainian = edition({id: '01989f47-4c2a-7a10-9e5b-751983624a27', editionSlug: 'frankenstein-uk-b2', language: LanguageCode.UK, cefrLevel: CEFRLevel.B2, editionType: 'machine_translation', isTranslation: true, title: 'Франкенштейн, або Сучасний Прометей', author: 'Мері Шеллі'});
const other = edition({id: '01989f47-4c2a-7a10-9e5b-751983624a28', editionSlug: 'lisova-pisnya-uk', workSlug: 'lisova-pisnya', language: LanguageCode.UK, cefrLevel: CEFRLevel.C1});

const member: TilePreferences = {lastOpenedRank: new Map(), selfLevel: CEFRLevel.B2, guest: false};

describe('work tiles', () => {
  it('shows a work once, never once per edition or once per language', () => {
    const tiles = groupIntoWorks([original, adapted, ukrainian, other], member);
    expect(tiles.map(tile => tile.key)).toEqual(['frankenstein', 'lisova-pisnya']);
  });

  it('speaks of the editions in the language it opens and names the other languages beside them', () => {
    const [tile] = groupIntoWorks([original, adapted, ukrainian, other], {...member, guest: true});
    expect(tile.edition).toBe(original);
    expect(tile.editions).toEqual([original, adapted]);
    expect(tile.alsoIn).toEqual([LanguageCode.UK]);
  });

  it('names no other language on a shelf of one', () => {
    expect(groupIntoWorks([original, adapted], member)[0].alsoIn).toEqual([]);
  });

  it('opens the edition the reader last opened', () => {
    const lastOpenedRank = new Map([[original.editionSlug, 0], [adapted.editionSlug, 1]]);
    expect(pickTileEdition([original, adapted], {...member, lastOpenedRank})).toBe(original);
  });

  it('otherwise opens the closest level at or below the self-reported level, else the lowest', () => {
    expect(pickTileEdition([original, adapted], member)).toBe(adapted);
    expect(pickTileEdition([original, adapted], {...member, selfLevel: CEFRLevel.C2})).toBe(original);
    expect(pickTileEdition([original, adapted], {...member, selfLevel: CEFRLevel.A2})).toBe(adapted);
    expect(pickTileEdition([original, adapted], {...member, selfLevel: null})).toBe(adapted);
  });

  it('opens the original for a guest, or the lowest level when the shelf language has none', () => {
    const guest: TilePreferences = {lastOpenedRank: new Map(), selfLevel: null, guest: true};
    expect(pickTileEdition([adapted, original], guest)).toBe(original);
    const adaptedC1 = edition({...adapted, editionSlug: 'frankenstein-en-c1-adapted', cefrLevel: CEFRLevel.C1});
    expect(pickTileEdition([adaptedC1, adapted], guest)).toBe(adapted);
  });

  it('puts originals before translations when sort keys tie', () => {
    expect([ukrainian, other].sort(originalsFirst)).toEqual([other, ukrainian]);
  });
});

describe('a level that has only its first chapter', () => {
  const first = edition({id: '01989f47-4c2a-7a10-9e5b-751983624a30', editionSlug: 'frankenstein-en-b1', cefrLevel: CEFRLevel.B1, editionType: 'adaptation', sample: {chapters: 1, of: 24, next: 2}});

  it('is opened by a reader who has no whole edition they can read, and by nobody else', () => {
    expect(pickTileEdition([original, first], {...member, selfLevel: CEFRLevel.B1})).toBe(first);
    expect(pickTileEdition([original, adapted, first], member)).toBe(adapted);
    expect(pickTileEdition([original, first], {...member, selfLevel: null, guest: true})).toBe(original);
  });

  it('says what it is and does not stretch the levels of the book', () => {
    expect(tileEditionsLabel([original, first])).toBe('Original C1 · Adapted B1, first chapter');
    expect(tileLevelRange([original, first])).toBe('C1');
  });
});

describe('the tile caption', () => {
  it('distinguishes a same-level modernisation from the original', () => {
    expect(tileEditionsLabel([modernised, original])).toBe('Original C1 · Lightly modernised C1');
  });
  it('lists the editions the work actually has, original first, and promises nothing else', () => {
    const original = edition({});
    const adapted = edition({id: '01989f47-4c2a-7a10-9e5b-751983624a26', editionSlug: 'frankenstein-en-b2', cefrLevel: CEFRLevel.B2, editionType: 'adaptation'});
    expect(tileEditionsLabel([adapted, original])).toBe('Original C1 · Adapted B2');
    expect(tileEditionsLabel([original])).toBe('Original C1');
  });
  it('distinguishes human and machine translations at the same level', () => {
    const translation = edition({id: '01989f47-4c2a-7a10-9e5b-751983624a27', editionSlug: 'frankenstein-uk', language: LanguageCode.UK, isTranslation: true, editionType: 'machine_translation'});
    const again = edition({id: '01989f47-4c2a-7a10-9e5b-751983624a28', editionSlug: 'frankenstein-uk-2', language: LanguageCode.UK, isTranslation: true, editionType: 'human_translation'});
    expect(tileEditionsLabel([translation, again])).toBe('Machine translation C1 · Human translation C1');
  });
});


describe('multiple adaptation levels', () => {
  it('preserves every available level', () => {
    const levels = [CEFRLevel.A1, CEFRLevel.A2, CEFRLevel.B1, CEFRLevel.B2, CEFRLevel.C1, CEFRLevel.C2];
    const variants = levels.map(level => edition({id: level, editionSlug: `book-${level}`, cefrLevel: level, editionType: 'adaptation'}));
    expect(tileEditionsLabel(variants)).toBe('Adapted A1 · Adapted A2 · Adapted B1 · Adapted B2 · Adapted C1 · Adapted C2');
  });
});

describe('the recommended order', () => {
  const book = (title: string, cefrLevel: CEFRLevel, wordCount: number, overrides: Partial<Book> = {}) =>
    edition({editionSlug: title, workSlug: title, title, cefrLevel, wordCount, ...overrides});
  const titles = (books: Book[]) => books.map(item => item.title);

  it('puts the reader\'s level first, then one up, one down, and the rest from the nearest level outward', () => {
    const shelf = [book('c2', CEFRLevel.C2, 1), book('a1', CEFRLevel.A1, 1), book('a2', CEFRLevel.A2, 1), book('b2', CEFRLevel.B2, 1), book('c1', CEFRLevel.C1, 1), book('b1', CEFRLevel.B1, 1)];
    expect(titles(shelf.sort(recommendedOrder(CEFRLevel.B1, LanguageCode.EN)))).toEqual(['b1', 'b2', 'a2', 'a1', 'c1', 'c2']);
  });

  it('breaks a tie inside a band by length, then originals, then title', () => {
    const shelf = [
      book('Zadig', CEFRLevel.B1, 500, {isTranslation: true}),
      book('Walden', CEFRLevel.B1, 500),
      book('Emma', CEFRLevel.B1, 900),
      book('Candide', CEFRLevel.B1, 500),
      book('Aesop', CEFRLevel.B2, 100),
    ];
    expect(titles(shelf.sort(recommendedOrder(CEFRLevel.B1, LanguageCode.EN)))).toEqual(['Candide', 'Walden', 'Zadig', 'Emma', 'Aesop']);
  });

  it('keeps another language after every band of the shelf\'s own', () => {
    const shelf = [book('other', CEFRLevel.B1, 1, {language: LanguageCode.UK}), book('far', CEFRLevel.C2, 9000), book('near', CEFRLevel.B1, 9000)];
    expect(titles(shelf.sort(recommendedOrder(CEFRLevel.B1, LanguageCode.EN)))).toEqual(['near', 'far', 'other']);
  });

  it('falls back to the alphabet for a reader without a level', () => {
    expect(titles([book('Walden', CEFRLevel.B1, 1), book('Emma', CEFRLevel.C2, 9)].sort(byTitle))).toEqual(['Emma', 'Walden']);
  });
});

describe('a book nobody has rated yet (W21)', () => {
  const fresh = edition({editionSlug: 'hound-en', workSlug: 'hound', title: 'The Hound', cefrLevel: CEFRLevel.C1, levelProvisional: true});
  const rated = (title: string, cefrLevel: CEFRLevel) => edition({editionSlug: title, workSlug: title, title, cefrLevel, wordCount: 100});

  it('reads "Not rated" where its level would be, never the stand-in the server sends', () => {
    expect(tileEditionsLabel([fresh])).toBe('Not rated');
  });

  it('is never matched to the reader\'s level: it comes after the rated books of the language', () => {
    const shelf = [fresh, rated('far', CEFRLevel.A1), rated('near', CEFRLevel.C1)];
    expect(shelf.sort(recommendedOrder(CEFRLevel.C1, LanguageCode.EN)).map(book => book.title)).toEqual(['near', 'far', 'The Hound']);
  });

  it('is not the edition a tile opens for a reader at its stand-in level when a rated one exists', () => {
    const adapted = edition({id: 'a', editionSlug: 'hound-en-b2', workSlug: 'hound', cefrLevel: CEFRLevel.B2, editionType: 'adaptation'});
    const reader: TilePreferences = {lastOpenedRank: new Map(), selfLevel: CEFRLevel.C1, guest: false};
    expect(pickTileEdition([fresh, adapted], reader)).toBe(adapted);
  });

  it('says the levels a work reaches as one level or as a range, and nothing for a work nobody has rated', () => {
    const b1 = edition({cefrLevel: CEFRLevel.B1, editionType: 'adaptation'});
    expect(tileLevelRange([adapted])).toBe('B2');
    expect(tileLevelRange([original, modernised])).toBe('C1');
    expect(tileLevelRange([original, b1, adapted])).toBe('B1–C1');
    expect(tileLevelRange([edition({levelProvisional: true})])).toBeNull();
  });
});
