import {visibleWords} from './visible-words';

it('checks the actual word bounds and skips the companion, unseen text and repeats', () => {
  const block = document.createElement('p');
  block.innerHTML = 'Fox fox foxes hare <span data-side="secondary">bee</span><br>cat';
  spyOn(Range.prototype, 'getBoundingClientRect').and.callFake(function(this: Range) {
    return new DOMRect(10, this.toString() === 'cat' ? 250 : 15, 30, 15);
  });
  const entries = visibleWords(block, new DOMRect(0, 0, 200, 100),
    new Set(['fox', 'hare', 'bee', 'cat']), new Set(['hare']), 'EN');
  expect([...entries]).toEqual(['fox']);
});
