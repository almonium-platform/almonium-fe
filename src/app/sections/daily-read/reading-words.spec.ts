import {partsOf} from './reading-words';

it('keeps punctuation and indexes repeated words by Unicode code point', () => {
  const text = '🐾 Fox, foxes, fox!';
  const parts = partsOf(text, 'EN', ['fox']);
  expect(parts.map(part => part.text).join('')).toEqual(text);
  expect(parts.filter(part => part.target).map(part => part.start)).toEqual([2, 14]);
});

it('highlights a whole phrase while leaving each word available for discovery', () => {
  const parts = partsOf('I gave up.', 'EN', ['gave up']);
  expect(parts.filter(p => p.target && p.word).map(p => p.text)).toEqual(['gave', 'up']);
});
