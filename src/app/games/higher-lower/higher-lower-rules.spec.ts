import {
  CLOSEST_RATIO, HigherLowerWord, formatFigure, formatRank, gapForPair, pickFirst, pickNext, ratioPhrase, scalePosition,
} from './higher-lower-rules';

function word(headword: string, perMillion: number): HigherLowerWord {
  return {headword, gloss: null, perMillion, rank: 1};
}

describe('Higher or Lower rules', () => {
  const pool = [word('a', 1000), word('b', 300), word('c', 100), word('d', 40), word('e', 10), word('f', 7), word('g', 2), word('h', 1.2)];

  it('narrows the gap from a hundred times to one and a half from the seventh pair', () => {
    expect(gapForPair(1)).toBe(100);
    expect(gapForPair(2)).toBeLessThan(gapForPair(1));
    expect(gapForPair(6)).toBeGreaterThan(1.5);
    expect(gapForPair(7)).toBe(1.5);
    expect(gapForPair(40)).toBe(1.5);
  });

  it('starts from a word the first gap fits from', () => {
    const first = pickFirst(pool, () => 0);
    expect(first!.perMillion * 100 <= 1000 || first!.perMillion / 100 >= 1.2).toBeTrue();
  });

  it('aims the gap and takes the nearest unused word on a log scale', () => {
    // From 100 going up by 8 aims at 800: a (1000) is nearer than b (300).
    expect(pickNext(word('c', 100), 4, pool, new Set(['c']), () => 0)!.headword).toBe('a');
    // Going down by 8 aims at 12.5: e (10).
    expect(pickNext(word('c', 100), 4, pool, new Set(['c']), () => 0.9)!.headword).toBe('e');
  });

  it('turns round when the aim leaves the batch, and skips used words', () => {
    // From 1000 up by 100 is out of range, so it goes down to 10.
    expect(pickNext(word('a', 1000), 1, pool, new Set(['a']), () => 0)!.headword).toBe('e');
    expect(pickNext(word('a', 1000), 1, pool, new Set(['a', 'e']), () => 0)!.headword).toBe('f');
  });

  it('never pairs two words closer than the closest ratio', () => {
    const tight = [word('x', 10), word('y', 11), word('z', 12.5)];
    expect(pickNext(word('x', 10), 9, tight, new Set(['x']), () => 0)).toBeNull();
    expect(13 / 10).toBeGreaterThanOrEqual(CLOSEST_RATIO);
  });

  it('writes figures whole from one up and with one decimal below', () => {
    expect(formatFigure(1400.4)).toBe('1,400');
    expect(formatFigure(39.81)).toBe('40');
    expect(formatFigure(0.42)).toBe('0.4');
  });

  it('rounds ranks to two significant figures and gives them an English ordinal', () => {
    expect(formatRank(2287)).toBe('2,300th');
    expect(formatRank(92)).toBe('92nd');
    expect(formatRank(51)).toBe('51st');
    expect(formatRank(16023)).toBe('16,000th');
  });

  it('says how far apart two words are in the reveal sentence words', () => {
    expect(ratioPhrase(1.5)).toBe('about one and a half times');
    expect(ratioPhrase(2.2)).toBe('about twice');
    expect(ratioPhrase(2.5)).toBe('about two and a half times');
    expect(ratioPhrase(3.4)).toBe('about 3 times');
    expect(ratioPhrase(233)).toBe('about 230 times');
  });

  it('places figures on a log scale of one to about three thousand and pins the ends', () => {
    expect(scalePosition(1)).toBe(0);
    expect(scalePosition(10)).toBeCloseTo(28.57, 1);
    expect(scalePosition(0.2)).toBe(0);
    expect(scalePosition(50000)).toBe(100);
  });
});
