import {AppConstants} from '../../app.constants';

/**
 * A book that can be read: one of the library's, by its edition slug, or the reader's own upload, by its id. The text,
 * the chapters and a chapter's words have the same address under either, so whatever a reader is given of one book is
 * asked for in one place for both.
 */
export type BookSource = {readonly slug: string} | {readonly importId: string};

export function bookSourceUrl(source: BookSource): string {
  return 'slug' in source
    ? `${AppConstants.PUBLIC_BOOKS_URL}/${encodeURIComponent(source.slug)}`
    : `${AppConstants.BOOK_IMPORTS_URL}/${source.importId}`;
}

/** Where a signed-in reader's place is kept: under the library book's id, or under the upload's. */
export type ProgressTarget = {readonly bookId: string} | {readonly importId: string};

export function progressUrl(target: ProgressTarget): string {
  return 'bookId' in target
    ? `${AppConstants.BOOKS_URL}/${target.bookId}/progress`
    : `${AppConstants.BOOK_IMPORTS_URL}/${target.importId}/progress`;
}
