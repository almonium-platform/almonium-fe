import {Book} from './book.model';
import {GENRES, PERIODS, SPACE, THEMES, about, inGroup, placeCounts, placeName, placeOf, subjectCounts, subjectWords} from './shelf-subjects';

const nothing = {genre: null, theme: null, place: null, period: null};
const book = (workSlug: string, subjects?: string[]) => ({workSlug, subjects}) as Book;

// As the server sends them: Dracula, A Princess of Mars, The Trial.
const dracula = ['FKC', '1DXR-RO-T', '1DDU-GB-ESL', '3MNQZ', 'FYL', 'FYD', '5TD-IE-A'];
const mars = ['FLR', 'FJ', '1ZMCM', '1KBB-US-SWA', 'FXV'];
const trial = ['FBC', 'FDV', '1DTJ', '3MPBF', 'FXP'];

describe('what a book is about', () => {
  it('reads a code by its beginning, so a narrower code is under the broader name', () => {
    const genre = (key: string) => GENRES.find(group => group.key === key)!;
    expect(inGroup(dracula, genre('horror'))).toBeTrue();
    expect(inGroup(dracula, genre('gothic'))).toBeTrue();
    expect(inGroup(dracula, genre('letters'))).toBeTrue();
    expect(inGroup(dracula, genre('crime'))).toBeFalse();
    expect(inGroup(undefined, genre('horror'))).toBeFalse();
  });

  it('finds the country a place is in, from its own code or from the place inside it', () => {
    expect(placeOf('1DDU')).toBe('GB');
    expect(placeOf('1DDU-GB-ESL')).toBe('GB');
    expect(placeOf('1DXR-RO-T')).toBe('RO');
    expect(placeOf('1KBB-US-SWA')).toBe('US');
    expect(placeOf('1ZMCM')).toBe(SPACE);
    expect(placeOf('1MTS')).toBe('AQ');
  });

  it('takes the country of a river or a range from the national group that named its stretch, and of nothing else', () => {
    expect(placeOf('1DZT-DE-E')).toBe('DE');
    expect(placeOf('1DZA-UK-T')).toBe('GB');
    expect(placeOf('1DZTC')).toBeNull();
    // the Polish-Lithuanian Commonwealth, and Martinique, which France's group added
    expect(placeOf('1QBD-XA-B')).toBeNull();
    expect(placeOf('1KJWWM-FR-A')).toBeNull();
  });

  it('has no country for a continent, a sea, or a code that is not a place', () => {
    expect(placeOf('1D')).toBeNull();
    expect(placeOf('1QSA')).toBeNull();
    expect(placeOf('FKC')).toBeNull();
  });

  it('keeps a book only when it is under every name chosen', () => {
    expect(about(dracula, nothing)).toBeTrue();
    expect(about(undefined, nothing)).toBeTrue();
    expect(about(dracula, {...nothing, genre: 'horror', place: 'RO', period: '19th'})).toBeTrue();
    expect(about(dracula, {...nothing, genre: 'horror', place: 'FR'})).toBeFalse();
    expect(about(trial, {...nothing, theme: 'politics', period: '20th'})).toBeTrue();
    expect(about(trial, {...nothing, theme: 'love'})).toBeFalse();
    expect(about(mars, {...nothing, place: SPACE})).toBeTrue();
    expect(about(undefined, {...nothing, genre: 'horror'})).toBeFalse();
  });

  it('narrows nothing by a name it does not know', () => {
    expect(about(dracula, {...nothing, genre: 'a-name-from-a-newer-client'})).toBeTrue();
  });

  it('counts works, not editions, under each name, the fullest first, and leaves empty names out', () => {
    const shelf = [book('dracula', dracula), book('dracula', dracula), book('mars', mars), book('carmilla', ['FKC']), book('untold')];
    expect(subjectCounts(shelf, GENRES).map(count => [count.key, count.works])).toEqual([
      ['horror', 2], ['adventure', 1], ['gothic', 1], ['letters', 1], ['science-fiction', 1],
    ]);
    expect(subjectCounts(shelf, THEMES).map(count => count.key)).toEqual(['journeys']);
    expect(subjectCounts(shelf, PERIODS).map(count => count.key)).toEqual(['19th']);
    expect(subjectCounts([book('untold')], GENRES)).toEqual([]);
  });

  it('counts the countries the stories are set in, each once for a work', () => {
    const shelf = [book('dracula', dracula), book('dracula', dracula), book('mars', mars), book('trial', trial), book('emma', ['FBC', '1DDU-GB-E'])];
    expect(placeCounts(shelf, place => place).map(count => [count.key, count.works])).toEqual([
      ['GB', 2], ['CZ', 1], ['RO', 1], [SPACE, 1], ['US', 1],
    ]);
  });

  it('names a country in the language asked for', () => {
    expect(placeName('RO', 'en')).toBe('Romania');
    expect(placeName('RO', 'de')).toBe('Rumänien');
    expect(placeName(SPACE, 'en')).toBe('Outer space');
  });

  it('gives the search box the shelf\'s names for a book', () => {
    const words = subjectWords(dracula);
    for (const word of ['horror', 'gothic', 'letters', 'romania', 'united kingdom', '19th century']) expect(words).toContain(word);
    expect(words).not.toContain('crime');
    expect(subjectWords(undefined)).toBe('');
    expect(subjectWords([])).toBe('');
  });
});
