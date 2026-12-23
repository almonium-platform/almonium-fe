import {ApiContractError} from '../../shared/runtime-validation';
import {BookExample, BookExampleSource, PASSAGE_LENGTH, bookExampleParts, bookSourceLine, parseBookExamples, passageOf, shownBookExample} from './book-examples';

describe('book examples', () => {
  const dubliners: BookExampleSource = {editionSlug: 'dubliners-en-original-b1', title: 'Dubliners', author: 'James Joyce', cefrLevel: 'B1', editionType: 'adaptation'};
  const example = (text: string, wordStart: number, wordEnd: number, book = dubliners): BookExample =>
    ({text, wordStart, wordEnd, chapterSequence: 3, book});
  const answer = (senses: unknown[]) => ({entry: 'bank', language: 'EN', senses});
  const sent = (text: string, editionType = 'adaptation') =>
    ({text, wordStart: 15, wordEnd: 19, chapterSequence: 3, book: {...dubliners, editionType}});

  it('reads the sentences by the key of the sense they show', () => {
    const bySense = parseBookExamples(answer([
      {senseKey: 'key-river', examples: [sent('We lay on the bank for some time without speaking.'), sent('The bank was steep.')]},
      {senseKey: 'key-money', examples: [sent('He went to the bank at noon.', 'original')]},
    ]));
    expect(Array.from(bySense.keys())).toEqual(['key-river', 'key-money']);
    expect(bySense.get('key-river')?.map(each => each.text)).toEqual(['We lay on the bank for some time without speaking.', 'The bank was steep.']);
    expect(bySense.get('key-money')?.[0]).toEqual({
      text: 'He went to the bank at noon.', wordStart: 15, wordEnd: 19, chapterSequence: 3, book: {...dubliners, editionType: 'original'},
    });
  });

  it('reads an answer with no senses, the one the server gives until sentences exist, as nothing to show', () => {
    expect(parseBookExamples(answer([])).size).toBe(0);
    expect(parseBookExamples(answer([{senseKey: 'key-river', examples: []}])).size).toBe(0);
  });

  it('leaves out a sentence from a kind of edition it has no label for, and refuses an answer of another shape', () => {
    const bySense = parseBookExamples(answer([{senseKey: 'key-river', examples: [sent('A retelling.', 'retelling'), sent('The bank was steep.')]}]));
    expect(bySense.get('key-river')?.map(each => each.text)).toEqual(['The bank was steep.']);
    expect(() => parseBookExamples({entry: 'bank'})).toThrowError(ApiContractError);
    expect(() => parseBookExamples(answer([{senseKey: 'key-river', examples: [{text: 'No book.', wordStart: 0, wordEnd: 2, chapterSequence: 1}]}]))).toThrowError(ApiContractError);
  });

  it('sets the word apart by the server’s offsets', () => {
    expect(bookExampleParts(example('We lay on the bank for some time without speaking.', 14, 18)))
      .toEqual({text: 'We lay on the bank for some time without speaking.', before: 'We lay on the ', word: 'bank', after: ' for some time without speaking.'});
  });

  it('counts the offsets in code points, not in UTF-16 units', () => {
    // 𝒜 and 😀 are one code point and two UTF-16 units each: counted by units the emphasis would fall on "e ba".
    const text = '𝒜 😀 on the bank.';
    expect(text.indexOf('bank')).toBe(13);
    expect(bookExampleParts(example(text, 11, 15))).toEqual({text, before: '𝒜 😀 on the ', word: 'bank', after: '.'});
  });

  it('emphasises nothing, and loses no text, when the offsets do not fit the sentence', () => {
    expect(bookExampleParts(example('The bank.', 40, 44))).toEqual({text: 'The bank.', before: 'The bank.', word: '', after: ''});
    expect(bookExampleParts(example('The bank.', 4, 2))).toEqual({text: 'The bank.', before: 'The ', word: '', after: 'bank.'});
  });

  it('names the author only for an original, and says of a level and a translation that the text is ours', () => {
    expect(bookSourceLine({...dubliners, editionType: 'original'})).toBe('Dubliners · James Joyce');
    expect(bookSourceLine({...dubliners, editionType: 'original', author: null})).toBe('Dubliners');
    expect(bookSourceLine(dubliners)).toBe('Dubliners · B1 version');
    expect(bookSourceLine({...dubliners, cefrLevel: null})).toBe('Dubliners · adapted version');
    expect(bookSourceLine({...dubliners, editionType: 'machine_translation'})).toBe('Dubliners · translation');
    expect(bookSourceLine({...dubliners, editionType: 'human_translation'})).toBe('Dubliners · translation');
  });

  it('links to the chapter in the reader with the sentence as the passage to open at', () => {
    const shown = shownBookExample(example('We lay on the bank for some time without speaking.', 14, 18));
    expect(shown.link).toEqual(['/books', 'dubliners-en-original-b1', '3']);
    expect(shown.query).toEqual({passage: 'We lay on the bank for some time without speaking.'});
    expect(shown.source).toBe('Dubliners · B1 version');
    expect(shown.parts.word).toBe('bank');
  });

  it('cuts a long sentence to the passage length by whole letters', () => {
    const passage = passageOf('😀'.repeat(PASSAGE_LENGTH + 20));
    expect(Array.from(passage).length).toBe(PASSAGE_LENGTH);
    expect(() => encodeURIComponent(passage)).not.toThrow();
  });
});
