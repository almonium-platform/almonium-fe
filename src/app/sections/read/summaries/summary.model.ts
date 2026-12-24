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

function notes(value: unknown) {
  return value == null ? [] : expectArray(value, 'summary.notes').map(item => {
    const note = expectRecord(item, 'summary.note');
    return {
      label: expectString(note['label'], 'note.label'),
      explanation: expectString(note['explanation'], 'note.explanation'),
    };
  });
}

export function parseSummary(value: unknown) {
  const summary = expectRecord(value, 'summary');
  return {
    book: parseSummaryTitle(summary['book']),
    language: summary['language'] == null ? 'en' : expectString(summary['language'], 'summary.language'),
    quick: summary['quick'] == null ? null : expectString(summary['quick'], 'summary.quick'),
    detailed: summary['detailed'] == null ? null : expectString(summary['detailed'], 'summary.detailed'),
    ending: summary['ending'] == null ? null : expectString(summary['ending'], 'summary.ending'),
    characters: notes(summary['characters']),
    themes: notes(summary['themes']),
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
