import {expectArray, expectNullableNumber, expectNullableString, expectNumber, expectRecord, expectString, expectUuid} from '../../shared/runtime-validation';

export interface ReviewBook {
  bookId: string;
  title: string | null;
  author: string | null;
  workSlug: string | null;
  editionSlug: string | null;
  saved: number;
  due: number;
}

export interface BookWord {
  itemId: string;
  entry: string;
  meaning: string | null;
  context: string | null;
  chapter: number | null;
  sequence: number | null;
}

/** Several reader pieces can belong to one printed chapter. Keep the piece on each passage link. */
export function savedChapters(words: BookWord[]) {
  const groups = new Map<number | null, BookWord[]>();
  for (const word of words) {
    const group = groups.get(word.chapter);
    if (group) group.push(word);
    else groups.set(word.chapter, [word]);
  }
  return Array.from(groups, ([chapter, items]) => ({ chapter, items }));
}

export function parseReviewBooks(value: unknown): ReviewBook[] {
  return expectArray(value, 'books').map(row => {
    const book = expectRecord(row, 'book');
    return {
      bookId: expectUuid(book['bookId'], 'bookId'),
      title: expectNullableString(book['title'], 'title'),
      author: expectNullableString(book['author'], 'author'),
      workSlug: expectNullableString(book['workSlug'], 'workSlug'),
      editionSlug: expectNullableString(book['editionSlug'], 'editionSlug'),
      saved: expectNumber(book['saved'], 'saved'),
      due: expectNumber(book['due'], 'due'),
    };
  });
}

export function parseBookWords(value: unknown): BookWord[] {
  return expectArray(value, 'words').map(row => {
    const word = expectRecord(row, 'word');
    return {
      itemId: expectUuid(word['itemId'], 'itemId'),
      entry: expectString(word['entry'], 'entry'),
      meaning: expectNullableString(word['meaning'], 'meaning'),
      context: expectNullableString(word['context'], 'context'),
      chapter: expectNullableNumber(word['chapter'], 'chapter'),
      sequence: expectNullableNumber(word['sequence'], 'sequence'),
    };
  });
}
