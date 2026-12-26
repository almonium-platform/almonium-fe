import {LanguageCode} from '../../models/language.enum';
import {isQuiet, putForward} from './quiet-books';

describe('quiet books', () => {
  const books = [{language: LanguageCode.EN}, {language: LanguageCode.RU}, {language: LanguageCode.UK}];

  it('leaves a quiet language off the shelf nobody asked anything of', () => {
    expect(putForward(books, false).map(book => book.language)).toEqual([LanguageCode.EN, LanguageCode.UK]);
  });

  it('shows every book once a language is chosen or a title is searched', () => {
    expect(putForward(books, true).length).toBe(3);
  });

  it('goes by the language a book is written in', () => {
    expect(isQuiet({language: LanguageCode.RU})).toBeTrue();
    expect(isQuiet({language: LanguageCode.EN})).toBeFalse();
  });
});
