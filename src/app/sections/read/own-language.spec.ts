import {LanguageCode} from '../../models/language.enum';
import {ownLanguage} from './own-language';

describe('ownLanguage', () => {
  it('is a fluent language other than the book’s, the interface’s first', () => {
    expect(ownLanguage([LanguageCode.EN, LanguageCode.UK], 'uk', LanguageCode.DE)).toBe(LanguageCode.UK);
    expect(ownLanguage([LanguageCode.EN, LanguageCode.UK], 'uk-UA', LanguageCode.DE)).toBe(LanguageCode.UK);
    expect(ownLanguage([LanguageCode.EN, LanguageCode.UK], null, LanguageCode.DE)).toBe(LanguageCode.EN);
    expect(ownLanguage([LanguageCode.EN, LanguageCode.UK], 'en', LanguageCode.EN)).toBe(LanguageCode.UK);
  });

  it('is none for a reader fluent only in the book’s language, or in nothing', () => {
    expect(ownLanguage([LanguageCode.EN], 'en', LanguageCode.EN)).toBeNull();
    expect(ownLanguage([], 'en', LanguageCode.DE)).toBeNull();
  });
});
