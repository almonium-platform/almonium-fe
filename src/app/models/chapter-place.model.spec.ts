import {chapterPlaceLabel, parseChapterPlace} from './chapter-place.model';

describe('chapter place', () => {
  it('names the part only of a chapter read in parts', () => {
    expect(chapterPlaceLabel({chapter: 2, part: null, parts: null})).toBe('chapter 2');
    expect(chapterPlaceLabel({chapter: 2, part: 3, parts: 6})).toBe('chapter 2, part 3');
  });

  it('reads the server’s place, and nothing where it says nothing', () => {
    expect(parseChapterPlace({chapter: 1, part: null, parts: null}, 'place')).toEqual({chapter: 1, part: null, parts: null});
    expect(parseChapterPlace(undefined, 'place')).toBeNull();
    expect(parseChapterPlace(null, 'place')).toBeNull();
  });
});
