import {chapterPlace, groupBookChapters, groupLevel, placeTitle} from './chapter-outline';
import {BookChapter, ChapterPart} from './book-chapter.model';

describe('chapter outline', () => {
  const row = (sequence: number, title: string, part?: ChapterPart, cefrEstimate = 'B2'): BookChapter =>
    ({id: String(sequence), sequence, title, analysisStatus: 'complete', cefrEstimate, descriptions: [], ...(part ? {part} : {})});

  it('puts parts under their chapter, keeping two long chapters in a row apart', () => {
    const groups = groupBookChapters([
      row(3, 'NIGHT.', {first: 3, number: 1, count: 2}), row(4, '', {first: 3, number: 2, count: 2}),
      row(1, 'Amok', {first: 1, number: 1, count: 2}), row(2, '', {first: 1, number: 2, count: 2}, 'C1'), row(5, ''),
    ]);
    expect(groups.map(group => group.parts.map(part => part.sequence))).toEqual([[1, 2], [3, 4], [5]]);
    expect(groupLevel(groups[0])).toBe('B2–C1');
    const title = (sequence: number) => placeTitle(chapterPlace(groups, chapter => chapter.sequence === sequence)!);
    expect([1, 2, 4, 5].map(title)).toEqual(['Amok', 'Amok · Part 2', 'Night · Part 2', 'Chapter 3']);
    expect(chapterPlace(groups, chapter => chapter.sequence === 9)).toBeNull();
  });

  it('keeps a later part whose beginning is missing as a chapter of its own', () => {
    expect(groupBookChapters([row(2, '', {first: 1, number: 2, count: 2})]).length).toBe(1);
  });
});
