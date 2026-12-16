import {expectArray, expectNumber, expectRecord, expectString} from '../../../shared/runtime-validation';

export function parseSummaryTitle(value: unknown) {
  const book = expectRecord(value, 'summary.book');
  return {
    workSlug: expectString(book['workSlug'], 'book.workSlug'),
    editionSlug: expectString(book['editionSlug'], 'book.editionSlug'),
    title: expectString(book['title'], 'book.title'),
    author: expectString(book['author'], 'book.author'),
    year: expectNumber(book['year'], 'book.year'),
    coverUrl: book['coverUrl'] == null ? null : expectString(book['coverUrl'], 'book.coverUrl'),
  };
}

export function parseSummary(value: unknown) {
  const summary = expectRecord(value, 'summary');
  return {
    book: parseSummaryTitle(summary['book']),
    nutshell: expectString(summary['nutshell'], 'summary.nutshell'),
    chapters: expectArray(summary['chapters'], 'summary.chapters').map(item => {
      const chapter = expectRecord(item, 'chapter');
      return {
        sequence: expectNumber(chapter['sequence'], 'chapter.sequence'),
        heading: expectString(chapter['heading'], 'chapter.heading'),
        recap: expectString(chapter['recap'], 'chapter.recap'),
      };
    }),
  };
}
