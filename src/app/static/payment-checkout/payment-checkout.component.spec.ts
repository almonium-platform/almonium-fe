import {buildSummary, successPath} from './payment-checkout.component';

describe('payment checkout', () => {
  it('sends a paid edition back to its book page and every other payment to the welcome page', () => {
    expect(successPath('/books/effi-briest-de-original?made=FR')).toBe('/books/effi-briest-de-original?made=FR');
    expect(successPath(null)).toBe('/payment/success');
  });

  it('follows no address a visitor could have written to lead somewhere else', () => {
    for (const next of ['https://evil.example/books/x?made=FR', '//evil.example', '/settings', '/books/x?made=FR&to=//evil.example', '/books/../auth?made=FR']) {
      expect(successPath(next)).toBe('/payment/success');
    }
  });

  it('describes a single payment as one, with nothing that renews', () => {
    const summary = buildSummary({currency_code: 'USD', totals: {total: '5.99'}, items: [{billing_cycle: null, product: {name: 'Almonium Edition'}}]});
    expect(summary?.oneOff).toBeTrue();
    expect(summary?.chargedNow).toContain('5.99');
    expect(summary?.billed).toBe('Once. Nothing renews.');
    expect(summary?.renews).toBeNull();
  });

  it('still describes a membership by its cadence', () => {
    const summary = buildSummary({currency_code: 'USD', totals: {total: '120'}, items: [{billing_cycle: {interval: 'year', frequency: 1}, product: {name: 'Almonium Premium'}}]});
    expect(summary?.oneOff).toBeFalse();
    expect(summary?.planLabel).toBe('Almonium Premium, annual');
    expect(summary?.renews).not.toBeNull();
  });
});
