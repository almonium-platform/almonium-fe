import {CEFRLevel} from '../../models/userinfo.model';
import {LanguageCode} from '../../models/language.enum';
import {Book} from './book.model';
import {ShelfFilter, kindsOn, languageCounts, lengthBand, passes, spellingChoices} from './shelf-filter';

function edition(overrides: Partial<Book>): Book {
  return {
    id: '01989f47-4c2a-7a10-9e5b-751983624a25',
    editionSlug: 'emma-en-original',
    workSlug: 'emma',
    title: 'Emma',
    author: 'Jane Austen',
    description: '',
    hook: 'A matchmaker who is wrong about everyone',
    whyRead: null,
    publicationYear: 1815,
    coverUrl: null,
    wordCount: 160000,
    language: LanguageCode.EN,
    cefrLevel: CEFRLevel.C1,
    progressPercentage: null,
    currentChapter: null, place: null,
    chapterCount: null,
    isTranslation: false,
    hasParallelTranslation: false,
    hasTranslation: true,
    languageVariants: [],
    favorite: false,
    editionType: 'original',
    spelling: 'en-GB',
    ...overrides,
  };
}

const everything: ShelfFilter = {language: '', kinds: new Set(), spelling: null, length: null, parallel: false, about: {genre: null, theme: null, place: null, period: null}, term: ''};
const original = edition({});
const adapted = edition({editionSlug: 'emma-en-b2', editionType: 'adaptation', cefrLevel: CEFRLevel.B2, wordCount: 60000});
const german = edition({editionSlug: 'emma-de', language: LanguageCode.DE, editionType: 'machine_translation', isTranslation: true, spelling: 'de-1996'});
const american = edition({editionSlug: 'walden-en', workSlug: 'walden', title: 'Walden', author: 'Henry David Thoreau', hook: 'Two years alone by a pond', spelling: 'en-US', wordCount: 20000});

describe('the shelf filter', () => {
  it('lets every edition through when nothing is chosen', () => {
    expect([original, adapted, german, american].every(book => passes(book, everything))).toBeTrue();
  });

  it('keeps only what the author wrote for "originals only"', () => {
    const originals = {...everything, kinds: new Set(['original'] as const)};
    expect([original, adapted, german].filter(book => passes(book, originals))).toEqual([original]);
  });

  it('leaves machine translations out when originals and adaptations are chosen', () => {
    const noTranslations = {...everything, kinds: new Set(['original', 'adapted'] as const)};
    expect([original, adapted, german].filter(book => passes(book, noTranslations))).toEqual([original, adapted]);
  });

  it('never drops an edition of a kind it does not know', () => {
    const unknown = edition({editionType: 'annotated'});
    expect(passes(unknown, {...everything, kinds: new Set(['original'] as const)})).toBeTrue();
  });

  it('narrows to a spelling, and offers neither to a text that mixes both or was never counted', () => {
    const british = {...everything, spelling: 'en-GB' as const};
    const mixed = edition({spelling: 'mixed'});
    const uncounted = edition({spelling: undefined});
    expect([original, american, mixed, uncounted].filter(book => passes(book, british))).toEqual([original]);
  });

  it('counts length in pages of 250 words: under 100 is short, over 300 is long', () => {
    expect(lengthBand(24_750)).toBe('short');
    expect(lengthBand(25_000)).toBe('medium');
    expect(lengthBand(75_000)).toBe('medium');
    expect(lengthBand(75_001)).toBe('long');
    expect([original, adapted, american].filter(book => passes(book, {...everything, length: 'short'}))).toEqual([american]);
  });

  it('finds a book by its title, its author, another edition\'s title, or a word about it', () => {
    const titled = edition({otherTitles: ['Emma, oder die Kunst der Liebe']});
    expect(passes(titled, {...everything, term: 'austen'})).toBeTrue();
    expect(passes(titled, {...everything, term: 'kunst'})).toBeTrue();
    expect(passes(titled, {...everything, term: 'matchmaker'})).toBeTrue();
    expect(passes(titled, {...everything, term: 'pond'})).toBeFalse();
  });

  it('keeps only the books under the genre, theme, country and century chosen', () => {
    const ghost = edition({workSlug: 'a-christmas-carol', title: 'A Christmas Carol', subjects: ['FKC', '1DDU-GB-ESL', '3MNBL', 'FXS', 'FYC']});
    const untold = edition({});
    const chosen = (choice: Partial<ShelfFilter['about']>) => ({...everything, about: {...everything.about, ...choice}});
    expect([ghost, untold].filter(book => passes(book, chosen({genre: 'horror'})))).toEqual([ghost]);
    expect(passes(ghost, chosen({genre: 'horror', theme: 'society', place: 'GB', period: '19th'}))).toBeTrue();
    expect(passes(ghost, chosen({genre: 'horror', place: 'FR'}))).toBeFalse();
    expect(passes(ghost, chosen({genre: 'crime'}))).toBeFalse();
  });

  it('finds a book by the shelf\'s name for what it is about', () => {
    const ghost = edition({title: 'A Christmas Carol', hook: null, subjects: ['FKC', '1DDU-GB-ESL', 'FYC']});
    expect(passes(ghost, {...everything, term: 'ghost'})).toBeTrue();
    expect(passes(ghost, {...everything, term: 'novella'})).toBeTrue();
    expect(passes(ghost, {...everything, term: 'united kingdom'})).toBeTrue();
    expect(passes(ghost, {...everything, term: 'crime'})).toBeFalse();
    expect(passes(edition({hook: null}), {...everything, term: 'ghost'})).toBeFalse();
  });

  it('does not search what a book is about for one or two letters', () => {
    expect(passes(edition({title: 'Persuasion', hook: 'An old love returns'}), {...everything, term: 'ol'})).toBeFalse();
  });
});

describe('what the shelf offers to choose from', () => {
  it('offers a language\'s two spellings only when the shelf has books in each', () => {
    expect(spellingChoices([original, american], LanguageCode.EN)).toEqual(['en-GB', 'en-US']);
    expect(spellingChoices([original, adapted], LanguageCode.EN)).toEqual([]);
    expect(spellingChoices([original, american], LanguageCode.FR)).toEqual([]);
    expect(spellingChoices([original, american], '')).toEqual([]);
  });

  it('offers only the kinds of text the shelf holds', () => {
    expect(kindsOn([original, german])).toEqual(['original', 'translation']);
  });

  it('counts the works a language can be read in, the fullest first', () => {
    expect(languageCounts([original, adapted, american, german])).toEqual([
      {language: LanguageCode.EN, works: 2},
      {language: LanguageCode.DE, works: 1},
    ]);
  });
});
