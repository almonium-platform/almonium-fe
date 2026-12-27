import {filterSummaries, languageName, levelToMark, parseSummary, parseSummaryTitle, summaryLanguages, summaryPageTitle, summaryPath} from './summary.model';

describe('summary model', () => {
  const book = {workSlug: 'great-expectations', editionSlug: 'great-expectations-fr-parallel', title: 'Les Grandes Espérances', author: 'Charles Dickens', year: 1861, coverUrl: null};
  const page = {book, nutshell: 'Pip…', chapters: [{sequence: 0, heading: 'Le cimetière', recap: 'Pip rencontre un forçat.'}]};

  it('reads a translated guide with the languages it can be read in', () => {
    const summary = parseSummary({...page, book: {...book, translations: ['de', 'fr']}, language: 'fr', original: 'en'});
    expect(summary.language).toBe('fr');
    expect(summary.original).toBe('en');
    expect(summary.book.translations).toEqual(['de', 'fr']);
  });

  it('takes a guide without those fields as the original with no translations', () => {
    const summary = parseSummary({...page, language: 'en'});
    expect(summary.original).toBe('en');
    expect(summary.book.translations).toEqual([]);
  });

  it('addresses the original by the book alone and a translation by its language', () => {
    expect(summaryPath('great-expectations', 'en', 'en')).toBe('/summaries/great-expectations');
    expect(summaryPath('great-expectations', 'FR', 'en')).toBe('/summaries/great-expectations/fr');
  });

  it('titles the page in the language of the guide', () => {
    expect(summaryPageTitle('Les Grandes Espérances', 'fr')).toBe('Les Grandes Espérances : résumé par chapitre | Almonium');
    expect(summaryPageTitle('Great Expectations', 'en')).toBe('Great Expectations summary by chapter | Almonium');
    expect(languageName('fr')).toBe('Français');
  });

  describe('the level pointed out beside a chapter', () => {
    const {editions} = parseSummary({...page, editions: [
      {editionSlug: 'original', cefrLevel: 'C1'}, {editionSlug: 'b2', cefrLevel: 'B2'}, {editionSlug: 'b1', cefrLevel: 'B1'},
    ]});
    const marked = (cameFrom: string | null, ownLevel: string | null) => levelToMark(editions, cameFrom, ownLevel)?.level ?? null;

    it('is the one the reader came from, whatever level they told us', () => {
      expect(marked('b1', 'C1')).toBe('B1');
      expect(marked('original', 'B1')).toBeNull();
    });

    it('is otherwise the hardest within their own level, or the easiest there is', () => {
      expect(marked(null, 'B2')).toBe('B2');
      expect(marked('another-book', 'B1')).toBe('B1');
      expect(marked(null, 'A2')).toBe('B1');
    });

    it('is nothing for a stranger, for a reader the original suits, or for a book with one text', () => {
      expect(marked(null, null)).toBeNull();
      expect(marked(null, 'C1')).toBeNull();
      expect(levelToMark(parseSummary(page).editions, null, 'A2')).toBeNull();
    });
  });

  describe('the shelf of guides', () => {
    const guide = (title: string, author: string, year: number, language: string, translations: string[] = []) =>
      parseSummaryTitle({workSlug: title, editionSlug: title, title, author, year, coverUrl: null, language, translations});
    const books = [
      guide('A Christmas Carol', 'Charles Dickens', 1843, 'en', ['de', 'uk']),
      guide('A Cidade e as Serras', 'José Maria de Eça de Queirós', 1901, 'pt'),
      guide('Amok', 'Stefan Zweig', 1922, 'de'),
    ];
    const titles = (term: string, language = '', order: 'title' | 'author' | 'year' = 'title') =>
      filterSummaries(books, {term, language, order}).map(book => book.title);

    it('finds a title or an author whatever the case, accents and order of the words', () => {
      expect(titles('eca queiros')).toEqual(['A Cidade e as Serras']);
      expect(titles('dickens carol')).toEqual(['A Christmas Carol']);
      expect(titles('nothing')).toEqual([]);
    });

    it('keeps the guides that can be read in a language, written or translated', () => {
      expect(summaryLanguages(books)).toEqual([{language: 'de', count: 2}, {language: 'en', count: 1}, {language: 'pt', count: 1}, {language: 'uk', count: 1}]);
      expect(titles('', 'de')).toEqual(['A Christmas Carol', 'Amok']);
    });

    it('orders by title, family name or year', () => {
      expect(titles('', '', 'author')).toEqual(['A Christmas Carol', 'A Cidade e as Serras', 'Amok']);
      expect(titles('', '', 'year')[2]).toBe('Amok');
    });
  });
});
