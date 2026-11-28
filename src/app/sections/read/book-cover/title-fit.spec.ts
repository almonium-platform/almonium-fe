import {titleFit, titleInitial} from './title-fit';

describe('cover titles (Book Covers 2a, 2b)', () => {
  // Ten pixels a character at 16px.
  const widthAt = (text: string, size: number): number => text.length * 10 * size / 16;

  it('takes the initial after any article', () => {
    expect(['Die Verwandlung', 'Le Comte de Monte-Cristo', 'L’Étranger', 'Don Quijote', 'Il fu Mattia Pascal', 'Theodora', 'Кобзар'].map(titleInitial))
      .toEqual(['V', 'C', 'É', 'D', 'F', 'T', 'К']);
  });

  it('steps down for a third line, then for a word wider than the column', () => {
    expect(titleFit('Emma', widthAt)).toBe('large');
    expect(titleFit('Pride and Prejudice', widthAt)).toBe('large');
    expect(titleFit('The Strange Case of Dr Jekyll and Mr Hyde', widthAt)).toBe('medium');
    expect(titleFit('x'.repeat(18), widthAt)).toBe('medium');
    expect(titleFit('x'.repeat(22), widthAt)).toBe('small');
    expect(titleFit('x'.repeat(23), widthAt)).toBe('line');
    expect(titleFit(`${'x'.repeat(12)}-${'x'.repeat(12)}`, widthAt)).toBe('large');
  });
});
