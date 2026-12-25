import {SpellWord, attempt, caughtSpellings, contextParts, gradeFor} from './spell-the-sound-rules';

export function spellWord(overrides: Partial<SpellWord> = {}): SpellWord {
  return {
    itemId: 'item-1',
    ipa: '/ˈkɒnʃəns/',
    clipUrl: null,
    pos: 'NOUN',
    meaning: 'the inner sense of right and wrong',
    accepted: ['conscience'],
    cells: [
      {letters: 'c', sound: 'ˈk', unusual: false}, {letters: 'o', sound: 'ɒ', unusual: false},
      {letters: 'n', sound: 'n', unusual: false}, {letters: 'sci', sound: 'ʃ', unusual: true},
      {letters: 'e', sound: 'ə', unusual: false}, {letters: 'n', sound: 'n', unusual: false},
      {letters: 'ce', sound: 's', unusual: false},
    ],
    context: '…instead of that serenity of conscience which allowed me…',
    contextWord: 'conscience',
    sourceBookTitle: 'Frankenstein',
    sourcePlace: {chapter: 9, part: null, parts: null},
    homophones: [],
    ...overrides,
  };
}

describe('Spell the sound rules', () => {
  it('ignores case and outer spaces, accepts every spelling, and counts diacritics', () => {
    const colour = spellWord({accepted: ['colour', 'color']});
    expect(attempt('  Colour ', colour)).toBe('right');
    expect(attempt('color', colour)).toBe('right');
    expect(attempt('collor', colour)).toBe('wrong');
    expect(attempt('   ', colour)).toBe('empty');
    expect(attempt('cafe', spellWord({accepted: ['café']}))).toBe('wrong');
  });

  it('tells the other word of a homophone pair apart from a miss', () => {
    const wretch = spellWord({accepted: ['wretch'], homophones: [{word: 'retch', meaning: 'to make the sound of vomiting'}]});
    expect(attempt('retch', wretch)).toBe('homophone');
    expect(attempt('wrech', wretch)).toBe('wrong');
  });

  it('grades Good without help, Hard with any help, Again when not right', () => {
    expect(gradeFor(true, false, [])).toBe('GOOD');
    expect(gradeFor(true, true, [])).toBe('HARD');
    expect(gradeFor(true, false, ['hear'])).toBe('HARD');
    expect(gradeFor(false, false, [])).toBe('AGAIN');
  });

  it('splits the sentence around the word as it was met', () => {
    expect(contextParts('I beheld the Wretch—the monster', 'wretch'))
      .toEqual({before: 'I beheld the ', word: 'Wretch', after: '—the monster'});
    expect(contextParts('nothing here', 'wretch')).toBeNull();
    expect(contextParts(null, 'wretch')).toBeNull();
  });

  it('collects each unusual letter group once, without stress marks', () => {
    const knowledge = spellWord({cells: [
      {letters: 'kn', sound: 'ˈn', unusual: true}, {letters: 'ow', sound: 'ɒ', unusual: true},
      {letters: 'l', sound: 'l', unusual: false},
    ]});
    expect(caughtSpellings([spellWord(), knowledge, spellWord()])).toEqual([
      {letters: 'sci', sound: '/ʃ/'}, {letters: 'kn', sound: '/n/'}, {letters: 'ow', sound: '/ɒ/'},
    ]);
  });
});
