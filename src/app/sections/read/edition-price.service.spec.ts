import {withoutEmptyCents} from './edition-price.service';

describe('withoutEmptyCents', () => {
  it('drops the cents of a round price', () => {
    expect(withoutEmptyCents('$5.00')).toBe('$5');
    expect(withoutEmptyCents('5,00\u00a0€')).toBe('5\u00a0€');
    expect(withoutEmptyCents('$1,000.00')).toBe('$1,000');
  });

  it('keeps cents that say something, and a currency that has none', () => {
    expect(withoutEmptyCents('$4.99')).toBe('$4.99');
    expect(withoutEmptyCents('$5.50')).toBe('$5.50');
    expect(withoutEmptyCents('¥500')).toBe('¥500');
  });
});
