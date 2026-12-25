import {expectNullableNumber, expectNumber, expectRecord} from '../shared/runtime-validation';

/** A place in a book as the server tells it: the author's chapter, and the part of it when the chapter is read in parts. */
export interface ChapterPlace {
  /** 1-based, counting the author's chapters. */
  chapter: number;
  /** 1-based; null for a chapter that is whole, as is `parts`. */
  part: number | null;
  parts: number | null;
}

/** Null for a book that does not say, and for one nobody has begun. */
export function parseChapterPlace(value: unknown, path: string): ChapterPlace | null {
  if (value === undefined || value === null) return null;
  const place = expectRecord(value, path);
  return {
    chapter: expectNumber(place['chapter'], `${path}.chapter`),
    part: expectNullableNumber(place['part'], `${path}.part`),
    parts: expectNullableNumber(place['parts'], `${path}.parts`),
  };
}

/** "chapter 2, part 3", inside a line of other facts. */
export function chapterPlaceLabel(place: ChapterPlace): string {
  return place.part === null
    ? $localize`chapter ${place.chapter}:chapter:`
    : $localize`chapter ${place.chapter}:chapter:, part ${place.part}:part:`;
}
