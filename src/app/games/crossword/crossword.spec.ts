import {buildGrid, cluesFor, letters} from './crossword';
import {Round} from './round';
import {sample} from './sample';

describe('Crossword', () => {
  it('blanks whole words, keeps the original source and falls back to translations', () => {
    const card = {entry: 'rain', language: 'EN', translations: [{id: '1', translation: 'дощ'}],
      sourceContext: 'Rain on the train, rain on the roof.', sourceBookTitle: 'Weather'};
    const clues = cluesFor([card, card, {...card, entry: 'wind'}, {...card, entry: 'fog', activeLearning: false}], 'EN');
    expect(clues.length).toBe(2);
    expect(clues[0].sentence).toBe('___ on the train, ___ on the roof.');
    expect(clues[0].source).toBe('Weather');
    expect(clues[1].sentence).toBe('');
    expect(clues[1].source).toBe('');
    expect(buildGrid(clues, 1)).toEqual([]);
  });

  it('makes a connected daily layout from unpositioned deck words', () => {
    const deck = sample.map(clue => ({...clue, position: undefined}));
    const grid = buildGrid(deck, 2);
    expect(grid.length).toBeGreaterThanOrEqual(6);
    const visited = new Set([grid[0]]);
    for (const word of visited) {
      word.cells.forEach(cell => cell.words.forEach(other => visited.add(other)));
      expect(word.cells.map(cell => cell.answer)).toEqual(word.letters);
    }
    expect(visited.size).toBe(grid.length);
    expect(grid.map(w => w.number)).toEqual(buildGrid(deck, 2).map(w => w.number));
  });

  it('lets the learner retry, switch directions and finish without breaking solved crossings', () => {
    const round = new Round(sample, 'FR', 0);
    expect(round.columns).toBe(8);
    expect(round.active.entry).toBe('attendre');
    round.type('entendre');
    expect(round.wrong).toBeTrue();
    round.type('attendre');
    expect(round.solved).toBe(1);
    const crossing = round.words.find(w => w.entry === 'tiède')!.cells[0];
    round.pick(crossing);
    if (round.active.down) round.pick(crossing);
    expect(round.active.entry).toBe('attendre');
    round.pick(crossing);
    expect(round.active.entry).toBe('tiède');
    round.type('tiède');
    expect(round.solved).toBe(2);
    expect(crossing.value).toBe('T');
    for (let i = 0; i < 6; i++) round.hint(3);
    expect(round.done).toBeTrue();
    expect(round.clean).toBe(1);
    expect(letters('Straße', 'DE').join('')).toBe('STRAẞE');
  });

  it('accepts either the whole word or just the gaps beside a repeated crossing letter', () => {
    for (const input of ['attendre', 'atendre']) {
      const round = new Round(sample, 'FR', 0);
      const across = round.active;
      round.select(round.words.find(word => word.entry === 'tiède')!);
      round.type('tiède');
      expect(across.cells[1].value).toBe('T');
      round.select(across);
      for (const letter of input) round.type(letter);
      expect(across.solved).toBeTrue();
    }
  });
});
