import {LanguageCode} from '../../models/language.enum';
import {ApiContractError} from '../../shared/runtime-validation';
import {CEFRLevel} from '../../models/userinfo.model';
import {parseBook, sampleLabel, parseBookMiniDetails, parseBookshelfView} from './book.model';

describe('book API runtime validation', () => {
  const book = {
    id: '01989f47-4c2a-7a10-9e5b-751983624a25',
    editionSlug: 'the-book-en',
    workSlug: 'the-book',
    title: 'The Book',
    author: 'An Author',
    description: 'A useful description.',
    publicationYear: 2026,
    coverUrl: '/cover.jpg',
    wordCount: 1000,
    language: LanguageCode.EN,
    cefrLevel: CEFRLevel.B1,
    progressPercentage: null,
    currentChapter: null, place: null,
    chapterCount: null,
    isTranslation: false,
    hasParallelTranslation: false,
    hasTranslation: false,
  };

  it('normalizes bookshelf summaries that omit detail-only fields', () => {
    const view = parseBookshelfView({
      continueReading: [book],
      available: [],
      favorites: [],
    });

    expect(view.continueReading[0].languageVariants).toEqual([]);
    expect(view.continueReading[0].favorite).toBeFalse();
  });

  it('keeps the original title only when the API names one', () => {
    expect(parseBook(book).originalTitle).toBeUndefined();
    expect(parseBook({...book, originalTitle: null}).originalTitle).toBeUndefined();
    expect(parseBook({...book, title: 'Книга', originalTitle: 'The Book'}).originalTitle).toBe('The Book');
    expect(() => parseBook({...book, originalTitle: 7})).toThrowError(ApiContractError);
  });

  it('reads that the spelling of an original was updated, and says nothing otherwise', () => {
    expect(parseBook({...book, spelling: 'en-US', spellingUpdated: true}).spellingUpdated).toBeTrue();
    expect(parseBook({...book, spelling: 'en-US', spellingUpdated: false}).spellingUpdated).toBeUndefined();
    expect(parseBook(book).spellingUpdated).toBeUndefined();
  });

  it('reads the spelling of a book and of its editions, and takes an unknown one for none', () => {
    const variant = {id: book.id, editionSlug: 'dracula-b1', language: LanguageCode.EN};
    const read = parseBook({...book, spelling: 'en-GB', languageVariants: [{...variant, spelling: 'mixed'}, {...variant, spelling: null}]});
    expect(read.spelling).toBe('en-GB');
    expect(read.languageVariants.map(edition => edition.spelling)).toEqual(['mixed', undefined]);
    expect(parseBook({...book, spelling: null}).spelling).toBeUndefined();
    expect(parseBook({...book, spelling: 'en-AU'}).spelling).toBeUndefined();
    expect(parseBook({...book, spelling: 'de-1996'}).spelling).toBe('de-1996');
    expect(parseBook({...book, spelling: 'pt-BR'}).spelling).toBe('pt-BR');
  });

  it('reads the line and the paragraph that sell a book, and takes a server that sends neither for none', () => {
    expect(parseBook({...book, subjects: ['FKC', '1DDU-GB-ESL']}).subjects).toEqual(['FKC', '1DDU-GB-ESL']);
    expect('subjects' in parseBook({...book, subjects: []})).toBeFalse();
    expect('subjects' in parseBook(book)).toBeFalse();
    const pitched = parseBook({...book, hook: 'The novel that shamed an empire.', whyRead: ' A clerk sells his name. It is still funny. '});
    expect(pitched.hook).toBe('The novel that shamed an empire.');
    expect(pitched.whyRead).toBe('A clerk sells his name. It is still funny.');
    expect(pitched.description).toBe('A useful description.');

    for (const silent of [book, {...book, hook: null, whyRead: null}, {...book, hook: '  ', whyRead: ''}, {...book, hook: 7, whyRead: {}}]) {
      const read = parseBook(silent);
      expect(read.hook).toBeNull();
      expect(read.whyRead).toBeNull();
    }
  });

  it('reads the line on a shelf row, which is never sent the paragraph', () => {
    const view = parseBookshelfView({continueReading: [], available: [{...book, hook: 'A whale, and the man who cannot let it go.'}, book], favorites: []});
    expect(view.available.map(row => row.hook)).toEqual(['A whale, and the man who cannot let it go.', null]);
    expect(view.available[0].whyRead).toBeNull();
  });

  it('reads that only the first chapter is here, and takes a server that says nothing for a whole book', () => {
    expect(parseBook({...book, sample: {chapters: 1, of: 21, next: 2}}).sample).toEqual({chapters: 1, of: 21, next: 2});
    expect(parseBook({...book, sample: null}).sample).toBeUndefined();
    // a collection: the story that is here need not be the first
    const story = parseBook({...book, sample: {chapters: 1, of: 8, next: 3, oneStory: true}});
    expect(story.sample).toEqual({chapters: 1, of: 8, next: 3, oneStory: true});
    expect(sampleLabel(story)).toBe('one story');
    expect(sampleLabel(parseBook({...book, sample: {chapters: 1, of: 21, next: 2}}))).toBe('first chapter');
    expect(parseBook(book).sample).toBeUndefined();
  });

  it('rejects an unknown language before it reaches reader state', () => {
    expect(() => parseBook({...book, language: 'INVALID'})).toThrowError(ApiContractError);
  });

  it('rejects numeric book identifiers', () => {
    expect(() => parseBook({...book, id: 1})).toThrowError(ApiContractError);
  });

  it('rejects malformed mini-details arrays', () => {
    expect(() => parseBookMiniDetails({
      progressPercentage: 20,
      currentChapter: null, place: null,
      chapterCount: null,
      language: LanguageCode.EN,
      languageVariants: {},
    })).toThrowError(ApiContractError);
  });
});
