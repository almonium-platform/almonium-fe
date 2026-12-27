import {authorShelf, nextWork, sequence, matchingWorks, openingLanguage, preferred, shelfLanguages, shelfRows, startingPoint} from './directory';
import {Book} from '../book.model';

describe('Library connections', () => {
  const original = {language: 'EN', editionType: 'original', cefrLevel: 'C1', wordCount: 100} as Book;
  const adapted = {...original, editionType: 'adaptation', cefrLevel: 'B1', wordCount: 200} as Book;

  it('browses authors by name, alias and book count without changing the directory', () => {
    const verne = {name: 'Jules Verne', aliases: ['Julio Verne', 'Жюль Верн'], slug: 'verne', works: ['a','b'], description: '', guide: ''};
    const dumas = {...verne, name: 'Alexandre Dumas', aliases: [], slug: 'dumas', works: ['c']};
    const authors = [verne, dumas];
    expect(authorShelf(authors, '', false)).toEqual([dumas, verne]);
    expect(authorShelf(authors, '', true)).toEqual([verne, dumas]);
    for (const term of ['VERNE', ' júlio ', 'жюль']) expect(authorShelf(authors, term, false)).toEqual([verne]);
    expect(authorShelf(authors, 'absent', false)).toEqual([]);
    expect(authors).toEqual([verne, dumas]);
  });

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
