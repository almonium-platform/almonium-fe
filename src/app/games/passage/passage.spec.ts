import {findPassage, samplePassage} from './passage';

describe('The passage', () => {
  it('requires three distinct words in the same context', () => {
    const deck = ['rain', 'wind', 'snow'].map(entry => ({entry, language: 'EN', translations: [], sourceContext: 'Rain, rain, wind.'}));
    expect(findPassage(deck)).toBeNull();
    deck[0].sourceContext = 'Rain, wind and snow.';
    const game = findPassage(deck)!;
    expect(game.gaps.map(g => g.answer)).toEqual(['Rain', 'wind', 'snow']);
  });

  it('returns a miss to the bank and uses each correct choice only once', () => {
    const game = samplePassage();
    game.choose('vif');
    game.fill(game.gaps[0]);
    expect(game.solved).toBe(0);
    expect(game.misses).toBe(1);
    game.choose('attendre');
    game.fill(game.gaps[0]);
    game.choose('attendre');
    expect(game.selected).toBe('');
    expect(game.solved).toBe(1);
  });
});
