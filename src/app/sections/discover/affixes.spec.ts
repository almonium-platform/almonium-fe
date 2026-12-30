import {affixIn, affixQuery, matchingGuides, parseAffixes, parseFormations} from './affixes';

describe('affix lookup', () => {
  it('accepts marked spellings across scripts and leaves ordinary words alone', () => {
    expect(affixQuery(' GE‑…‑T ', 'DE')).toBe('ge-...-t');
    expect(affixQuery('-LIK', 'TR')).toBe('-lık');
    expect(affixQuery('-的', 'JA')).toBe('-的');
    expect(affixQuery('re-enter', 'EN')).toBeNull();
    expect(affixQuery('по-...-', 'RU')).toBeNull();
  });

  it('keeps all matches, with a dedicated guide before a variant', () => {
    const guide = {language: 'de', kind: 'prefix', caution: 'Check.', patterns: [{
      baseClass: 'N', resultClass: 'N', meaning: 'Test', productivity: 'Limited', level: 'restricted',
      examples: [{base: 'X', word: 'anX', gloss: 'Test', baseAvailable: true, wordAvailable: false}],
    }]};
    const entries = parseAffixes([
      {...guide, form: 'a-', variants: [{form: 'an-', when: 'Before vowels'}]},
      {...guide, form: 'an-', variants: []},
    ], 'DE');
    expect(matchingGuides(entries, 'an-')).toEqual([entries[1], entries[0]]);
    expect(() => parseAffixes([{...entries[0], variants: [{}]}], 'DE')).toThrow();
    expect(() => parseAffixes([{...entries[0], kind: 'circumfix'}], 'DE')).toThrow();
    const link = {form: 'an-', kind: 'prefix' as const, base: 'X', baseAvailable: false};
    expect(() => parseFormations([null], 'DE')).toThrow();
    expect(() => parseFormations([{...link, base: ' '}], 'DE')).toThrow();
    expect(parseFormations([link], 'DE')).toEqual([link]);
    expect(() => parseFormations([{...link, kind: 'suffix'}], 'DE')).toThrow();
  });

  it('highlights visible letters on either or both sides of a named result', () => {
    expect(affixIn({form: 'un-', kind: 'prefix'}, 'unhappy')).toEqual({prefix: 'un', stem: 'happy', suffix: ''});
    expect(affixIn({form: '-ness', kind: 'suffix'}, 'happiness')).toEqual({prefix: '', stem: 'happi', suffix: 'ness'});
    const entry = {form: 'ge-...-t', kind: 'circumfix' as const, variants: [{form: 'ge-...-et', when: 'After t'}]};
    expect(affixIn(entry, 'gepunktet')).toEqual({prefix: 'ge', stem: 'punkt', suffix: 'et'});
    expect(affixIn(entry, 'gemalt')).toEqual({prefix: 'ge', stem: 'mal', suffix: 't'});
    expect(affixIn(entry, 'Punkt')).toEqual({prefix: '', stem: 'Punkt', suffix: ''});
    expect(affixIn({form: '-er', kind: 'suffix'}, 'er').stem).toBe('er');
  });
});
