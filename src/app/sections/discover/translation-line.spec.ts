import {isolated, translationLine} from './translation-line';

describe('translationLine', () => {
  it('lists translations with the comma of their script', () => {
    expect(translationLine(['wissen', 'kennen'])).toBe('wissen, kennen');
    expect(translationLine(['знати', 'відати'])).toBe('знати, відати');
    expect(translationLine(['خزانة', 'دولاب'])).toBe('خزانة، دولاب');
    expect(translationLine(['گفتن', 'بیان کردن'])).toBe('گفتن، بیان کردن');
    expect(translationLine(['dolap'])).toBe('dolap');
    expect(translationLine([])).toBe('');
  });
});

describe('isolated', () => {
  it('keeps Arabic and Persian text in its own direction inside a left-to-right line', () => {
    expect(isolated('اغلب با فعل مجهول مثل man')).toBe('\u2068اغلب با فعل مجهول مثل man\u2069');
    expect(isolated('often a passive')).toBe('often a passive');
    expect(isolated('')).toBe('');
  });
});
