import {LanguageCode} from '../models/language.enum';
import {varietyLabel} from './language-varieties';

describe('varietyLabel', () => {
  it('keeps configured labels and names other regions in the interface language', () => {
    expect(varietyLabel(LanguageCode.EN, 'en-gb')).toBe('British');
    expect(varietyLabel(LanguageCode.EN, 'en-IE', 'en')).toBe('Ireland');
    expect(varietyLabel(LanguageCode.UK, 'uk-UA', 'uk')).toBe('Україна');
    expect(varietyLabel(LanguageCode.ZH, 'zh-Hant-TW', 'en')).toBe('Taiwan');
    expect(varietyLabel(LanguageCode.ES, 'es-419')).toBe('Latin America');
  });

  it('keeps tags without a usable region instead of guessing an accent', () => {
    expect(varietyLabel(LanguageCode.EN, 'en')).toBe('en');
    expect(varietyLabel(LanguageCode.EN, 'en_XX')).toBe('en_XX');
  });
});
