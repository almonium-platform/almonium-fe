import {BookChapter, ChapterPart, chapterLevelRange, displayChapterTitle} from './book-chapter.model';

/** A chapter as the author wrote it, and the parts it is read in: one, unless the Studio cut it by size. */
export interface ChapterGroup<T> {
  /** 1-based, counting the author's chapters and never the parts. */
  number: number;
  parts: T[];
}

export interface ChapterPlace<T> {
  group: ChapterGroup<T>;
  /** 1-based. */
  part: number;
}

/** Puts the parts of a cut chapter back under it; `partOf` says which part a row is, if it is only one. */
export function groupChapters<T>(chapters: readonly T[], partOf: (chapter: T) => ChapterPart | undefined): ChapterGroup<T>[] {
  const groups: ChapterGroup<T>[] = [];
  for (const chapter of chapters) {
    const last = groups.at(-1);
    const part = partOf(chapter);
    if (last && part && part.number > 1 && partOf(last.parts[0])?.first === part.first) last.parts.push(chapter);
    else groups.push({number: groups.length + 1, parts: [chapter]});
  }
  return groups;
}

export function groupBookChapters(chapters: readonly BookChapter[]): ChapterGroup<BookChapter>[] {
  return groupChapters([...chapters].sort((a, b) => a.sequence - b.sequence), chapter => chapter.part);
}

export function chapterPlace<T>(groups: readonly ChapterGroup<T>[], isIt: (chapter: T) => boolean): ChapterPlace<T> | null {
  for (const group of groups) {
    const index = group.parts.findIndex(isIt);
    if (index >= 0) return {group, part: index + 1};
  }
  return null;
}

export function partLabel(part: number): string {
  return $localize`:A piece of a long chapter:Part ${part}:number:`;
}

/** The chapter's own title; one without a title goes by its number. */
export function groupTitle(group: ChapterGroup<{title: string}>): string {
  const title = displayChapterTitle(group.parts[0].title);
  return title === '' ? $localize`Chapter ${group.number}:number:` : title;
}

/** "Der Amokläufer" where the chapter starts, "Der Amokläufer · Part 3" further in. */
export function placeTitle(place: ChapterPlace<{title: string}>): string {
  const title = groupTitle(place.group);
  return place.part > 1 ? `${title} · ${partLabel(place.part)}` : title;
}

export function groupLevel(group: ChapterGroup<BookChapter>): string | null {
  return chapterLevelRange(group.parts);
}
