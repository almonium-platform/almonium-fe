import {compareVocabulary, parseVocabulary, VocabularyProfile} from './vocabulary-profile';

describe('vocabulary profile', () => {
  const profile = (wordsFor95: number | null, wordsFor98: number | null): VocabularyProfile =>
    ({words: 160000, names: 4800, headwords: 6500, sentenceWords: 17.8, wordsFor95, wordsFor98, coverage: []});

  it('puts the editions side by side at 98%, to the hundred', () => {
    const comparison = compareVocabulary([{slug: 'b1', vocabulary: profile(3097, 6183)}, {slug: 'original', vocabulary: profile(6183, 17291)}])!;
    expect(comparison.percent).toBe(98);
    expect(comparison.rows.map(row => [row.edition.slug, row.words, row.width])).toEqual([['original', 17300, 100], ['b1', 6200, 36]]);
  });

  it('tells the whole group at 95% when one edition asks for too much at 98%', () => {
    const comparison = compareVocabulary([{vocabulary: profile(12635, 37311)}, {vocabulary: profile(5000, 9000)}])!;
    expect(comparison.percent).toBe(95);
    expect(comparison.rows.map(row => row.words)).toEqual([12600, 5000]);
  });

  it('says nothing of an edition nobody has counted, or whose words no list has', () => {
    expect(compareVocabulary([{}, {}])).toBeNull();
    expect(compareVocabulary([{vocabulary: profile(null, null)}])).toBeNull();
    expect(compareVocabulary([{}, {vocabulary: profile(3000, 6000)}])!.rows.length).toBe(1);
  });

  it('reads the server’s figures and leaves out what was not sent', () => {
    expect(parseVocabulary(null, 'book.vocabulary')).toEqual({});
    const sent = {...profile(3097, null), coverage: [{words: 5000, share: 0.97}]};
    expect(parseVocabulary(sent, 'book.vocabulary').vocabulary).toEqual(sent);
    expect(() => parseVocabulary({words: 'many'}, 'book.vocabulary')).toThrowError();
  });
});
