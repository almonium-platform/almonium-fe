import {parseTranslationOrder} from './translation-order.model';

describe('translation order', () => {
  const order = {
    id: '01989f47-4c2a-7a10-9e5b-7519836240aa', userId: '01989f47-4c2a-7a10-9e5b-7519836240ab',
    bookId: '01989f47-4c2a-7a10-9e5b-751983624a25', bookTitle: 'Effi Briest', bookAuthor: 'Theodor Fontane',
    bookEditionSlug: 'effi-briest-de-original', language: 'FR', status: 'ASKED',
    fulfilledBookId: null, fulfilledEditionSlug: null, createdAt: '2026-12-26T10:00:00Z', seenAt: null,
  };

  it('knows a request the reader paid for from one that spends the month’s allowance', () => {
    expect(parseTranslationOrder({...order, paid: true}).paid).toBeTrue();
    expect(parseTranslationOrder({...order, paid: false}).paid).toBeFalse();
  });

  it('reads an answer without the field as unpaid', () => {
    expect(parseTranslationOrder(order).paid).toBeFalse();
  });
});
