import {compareVocabulary, parseVocabulary, VocabularyProfile} from './vocabulary-profile';

describe('vocabulary profile', () => {
  const profile = (wordsFor95: number | null, wordsFor98: number | null): VocabularyProfile =>
    ({words: 160000, names: 4800, headwords: 6500, sentenceWords: 17.8, wordsFor95, wordsFor98, coverage: []});

  const edition = (slug: string, wordsFor95: number | null, language = 'EN') => ({slug, language, vocabulary: profile(wordsFor95, null)});

  it('puts the editions side by side, to the hundred, the most words first', () => {
    const rows = compareVocabulary([edition('b1', 3097), edition('original', 6183)])!;
    expect(rows.map(row => [row.edition.slug, row.words, row.beyond, row.width])).toEqual([['original', 6200, false, 100], ['b1', 3100, false, 50]]);
  });

  it('says "more than 30,000" of a text past the word lists instead of leaving it out', () => {
    const rows = compareVocabulary([edition('b2', 15000), edition('original', 79176), edition('unlisted', null), edition('close', 29000)])!;
    expect(rows.map(row => [row.edition.slug, row.words, row.beyond, row.width])).toEqual([
      ['unlisted', 30000, true, 100], ['original', 30000, true, 100], ['close', 29000, false, 97], ['b2', 15000, false, 50],
    ]);
  });

  it('shows a single counted edition in any language', () => {
    expect(compareVocabulary([edition('hu', 5841, 'HU')])?.[0].words).toBe(5800);
    expect(compareVocabulary([edition('uk', 62738, 'UK')])?.[0].beyond).toBe(true);
  });

  it('leaves out editions without a vocabulary profile', () => {
    expect(compareVocabulary([{language: 'EN'}])).toBeNull();
    expect(compareVocabulary([{language: 'EN'}, {...edition('b1', 3000)}])!.length).toBe(1);
  });

  it('reads the server’s figures and leaves out what was not sent', () => {
    expect(parseVocabulary(null, 'book.vocabulary')).toEqual({});
    const sent = {...profile(3097, null), coverage: [{words: 5000, share: 0.97}]};
    expect(parseVocabulary(sent, 'book.vocabulary').vocabulary).toEqual(sent);
    expect(() => parseVocabulary({words: 'many'}, 'book.vocabulary')).toThrowError();
  });
});
