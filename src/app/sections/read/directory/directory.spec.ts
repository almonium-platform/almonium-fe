import {authorLanguages, authorShelf, lifeOf, nextWork, sequence, matchingWorks, openingLanguage, preferred, seriesShelf, shelfLanguages, shelfRows, startingPoint} from './directory';
import {Book} from '../book.model';

describe('Library connections', () => {
  const original = {language: 'EN', editionType: 'original', cefrLevel: 'C1', wordCount: 100} as Book;
  const adapted = {...original, editionType: 'adaptation', cefrLevel: 'B1', wordCount: 200} as Book;

  it('finds every work by a localized name or series title', () => {
    const index = {authors: [{name: 'Jules Verne', aliases: ['Julio Verne'], slug: 'verne', works: ['a','b'], description: '', guide: ''}], series: []};
    expect([...matchingWorks(index, 'júlio')]).toEqual(['a', 'b']);
    expect([...matchingWorks({authors: [], series: [{name: 'Alice', order: 'ordered', slug: 'a', works: ['x']}]}, 'alice')]).toEqual(['x']);
  });
  it('recommends the easiest rated edition, but continues in the current language and kind', () => {
    const translation = {...adapted, language: 'ES', editionType: 'human_translation'} as Book;
    expect(startingPoint([original, translation])).toBe(original);
    expect(startingPoint([translation])).toBe(translation);
    expect(startingPoint([original, adapted])).toBe(adapted);
    expect(startingPoint([{...adapted, levelProvisional: true}, original])).toBe(original);
    expect(preferred([adapted, original], original)).toBe(original);
  });

  const late = {...original, workSlug: 'late', publicationYear: 1915};
  const early = {...original, workSlug: 'early', publicationYear: 1887};
  const earlyEasy = {...early, editionType: 'adaptation', cefrLevel: 'B1'} as Book;
  const earlyGerman = {...early, language: 'DE', editionType: 'machine_translation', cefrLevel: 'B2'} as Book;
  const books = [late, earlyEasy, earlyGerman, early];

  it('puts a language the books were written in before an equal one they were translated into', () => {
    expect(shelfLanguages([earlyGerman, early]).map(l => l.language)).toEqual(['EN', 'DE']);
  });

  describe('the shelf of authors', () => {
    const person = (slug: string, name: string, description: string, works: string[], aliases: string[] = []) => ({slug, name, description, works, aliases, guide: ''});
    const edition = (workSlug: string, title: string, language: string, editionType = 'original') => ({...original, workSlug, title, language, editionType} as Book);
    const index = {series: [], authors: [
      person('dumas-fils', 'Alexandre Dumas fils', 'French writer (1824–1895)', ['camelias']),
      person('chekhov', 'Anton Chekhov', 'Russian author (1860-1904)', ['ward', 'dog', 'steppe']),
      person('twain', 'Mark Twain', 'American author', ['finn'], ['Samuel Clemens', 'Марк Твен']),
      person('gone', 'Nobody Here', '', ['unpublished']),
    ]};
    const shelf = [edition('camelias', 'La Dame aux camélias', 'FR'), edition('camelias', 'The Lady of the Camellias', 'EN', 'machine_translation'),
      edition('ward', 'Палата № 6', 'RU'), edition('steppe', 'Степь', 'RU'), edition('dog', 'The Lady with the Dog', 'EN'), edition('finn', 'Huckleberry Finn', 'EN')];
    const slugs = (filter: object) => authorShelf(index, shelf, {term: '', language: '', order: 'name', ...filter}).map(tile => tile.author.slug);

    it('takes the years out of a description, wherever they stand', () => {
      expect(lifeOf('Norwegian novelist (1882–1949) and Nobel laureate')).toEqual({role: 'Norwegian novelist and Nobel laureate', years: '1882–1949'});
      expect(lifeOf('Argentine poet')).toEqual({role: 'Argentine poet', years: ''});
    });
    it('sorts by family name, by books and by birth, and leaves out an author with nothing to read', () => {
      expect(slugs({})).toEqual(['chekhov', 'dumas-fils', 'twain']);
      expect(slugs({order: 'books'})[0]).toBe('chekhov');
      expect(slugs({order: 'year'})).toEqual(['dumas-fils', 'chekhov', 'twain']);
    });
    it('finds an author by another name or by a book', () => {
      expect(slugs({term: 'clemens'})).toEqual(['twain']);
      expect(slugs({term: ' ТВЕН '})).toEqual(['twain']);
      expect(slugs({term: 'camelias'})).toEqual(['dumas-fils']);
      expect(slugs({term: 'nobody'})).toEqual([]);
    });
    it('counts what can be read in the language and tells who wrote in it', () => {
      const english = authorShelf(index, shelf, {term: '', language: 'en', order: 'name'});
      expect(english.map(({author, native, count, only}) => [author.slug, native, count, only])).toEqual([
        ['chekhov', false, 1, 'The Lady with the Dog'], ['dumas-fils', false, 1, 'The Lady of the Camellias'], ['twain', true, 1, 'Huckleberry Finn'],
      ]);
      expect(authorLanguages(index, shelf)[0]).toEqual({language: 'en', count: 3});
    });
  });

  it('shows a series by its first books, the fullest first, and says how many it is missing', () => {
    const edition = (workSlug: string, publicationYear: number, editionType = 'original', language = 'EN') =>
      ({...original, workSlug, title: workSlug, publicationYear, editionType, language} as Book);
    const holmes = {slug: 'holmes', name: 'Holmes', order: 'independent' as const, works: ['valley', 'scarlet', 'four', 'hound', 'return'],
      volumes: ['valley', 'scarlet', 'four', 'hound', 'return', null].map(workSlug => ({workSlug}))};
    const alice = {slug: 'alice', name: 'Alice', order: 'ordered' as const, works: ['wonderland', 'glass']};
    const index = {series: [alice, holmes, {slug: 'none', name: 'None', order: 'catalog' as const, works: ['gone']}],
      authors: [{slug: 'doyle', name: 'Arthur Conan Doyle', aliases: [], description: '', guide: '', works: ['scarlet']}]};
    const tiles = seriesShelf(index, [edition('glass', 1871), edition('wonderland', 1865), edition('valley', 1915), edition('scarlet', 1887, 'machine_translation', 'DE'),
      edition('scarlet', 1887), edition('hound', 1902), edition('four', 1890), edition('return', 1905)]);
    expect(tiles.map(({series, writers, count, total}) => [series.slug, writers, count, total])).toEqual([['holmes', 'Arthur Conan Doyle', 5, 6], ['alice', '', 2, 2]]);
    expect(tiles[0].covers.map(b => b.workSlug)).toEqual(['scarlet', 'four', 'hound', 'return']);
    expect(tiles[0].covers[0].language).toBe('EN' as Book['language']);
    expect(tiles[1].covers.map(b => b.workSlug)).toEqual(['wonderland', 'glass']);
  });

  it('counts works, not editions, for each language', () => {
    expect(shelfLanguages(books)).toEqual([{language: 'EN', count: 2}, {language: 'DE', count: 1}]);
  });
  it('opens in the first language asked for that the shelf has, else in the one it was written in', () => {
    expect(openingLanguage(books, [undefined, 'FR', 'DE'])).toBe('DE');
    expect(openingLanguage(books, [null, 'FR'])).toBe('EN');
    expect(openingLanguage([earlyGerman], [])).toBe('DE');
    expect(openingLanguage([], ['EN'])).toBe('');
  });
  it('lists works by year with the easiest edition first, and opens the original', () => {
    const rows = shelfRows(['late', 'early', 'gone'], books, 'EN', false);
    expect(rows.map(row => row.book)).toEqual([early, late]);
    expect(rows[0].editions).toEqual([earlyEasy, early]);
  });
  it('keeps the order of a series meant to be read in order, and the row of a work the language lacks', () => {
    const rows = shelfRows(['late', 'early'], books, 'DE', true);
    expect(rows).toEqual([{book: late, editions: [], number: 1}, {book: earlyGerman, editions: [earlyGerman], number: 2}]);
  });
});

it('counts missing volumes and never skips one in a sequential story', () => {
  const series = {name: 'Set', slug: 'set', order: 'ordered' as const, works: ['a', 'c'],
    volumes: [{workSlug: 'a'}, {catalogWorkId: 'b'}, {workSlug: 'c'}]};
  expect(sequence(series).length).toBe(3);
  expect(nextWork(series, 'a')).toBeUndefined();
  expect(nextWork({...series, order: 'independent'}, 'a')).toBe('c');
});
