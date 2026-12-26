import {LanguageCode} from '../../models/language.enum';

/**
 * Languages whose books are on the shelf but are not put forward. They are left off the landing page and off
 * the shelf a visitor sees before choosing anything. Choosing the language, or searching for a title or an
 * author, shows them like any other book, and so does a direct link.
 */
export const QUIET_LANGUAGES: readonly LanguageCode[] = [LanguageCode.RU];

/** Whether a book is one of those: by the language it is written in, so a translation of it is not. */
export function isQuiet(book: {language: LanguageCode}): boolean {
  return QUIET_LANGUAGES.includes(book.language);
}

/** The books to show when the visitor has `asked` for nothing: a language or a search term lifts the rule. */
export function putForward<T extends {language: LanguageCode}>(books: readonly T[], asked: boolean): T[] {
  return asked ? [...books] : books.filter(book => !isQuiet(book));
}
