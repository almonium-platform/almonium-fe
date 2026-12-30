import {CardDto} from '../../models/card.model';
import {chapterPlaceLabel} from '../../models/chapter-place.model';

export interface Clue {
  entry: string;
  letters: string[];
  meaning: string;
  sentence: string;
  source: string;
  position?: [row: number, col: number, down: boolean];
}

export interface Cell {
  row: number;
  col: number;
  number?: number;
  words: Word[];
  answer: string;
  value: string;
}

export interface Word extends Clue {
  down: boolean;
  cells: Cell[];
  number: number;
  solved: boolean;
  missed: boolean;
  hint: number;
}

export function letters(text: string, language: string): string[] {
  if (language === 'FR' || language === 'ES') {
    text = text.normalize('NFD').replace(/\p{M}/gu, '');
  }
  return Array.from(text.normalize('NFC').replaceAll('ß', 'ẞ')
    .toLocaleUpperCase(language === 'TR' ? 'tr' : 'en'));
}

export function cluesFor(cards: CardDto[], language: string): Clue[] {
  const clues = new Map<string, Clue>();
  for (const card of cards) {
    const entry = card.entry.trim().normalize('NFC');
    if (card.activeLearning === false || !/^\p{L}{3,12}$/u.test(entry)) continue;
    const answer = letters(entry, language);
    const key = answer.join('');
    if (clues.has(key) || answer.length > 12) continue;
    const meaning = card.translations.map(t => t.translation.trim()).filter(Boolean).join(' · ');
    // The entry above is letters only, so it is safe to use as a literal pattern.
    const match = new RegExp('(?<![\\p{L}\\p{M}])' + entry + '(?![\\p{L}\\p{M}])', 'giu');
    let sentence = '';
    let source = '';
    for (const context of [card.sourceContext, ...card.examples?.map(e => e.example) ?? []]) {
      if (!context?.trim() || !context.match(match)) continue;
      sentence = context.trim().replace(match, '___');
      if (context === card.sourceContext && card.sourceBookTitle) {
        source = card.sourceBookTitle + (card.sourcePlace ? ' · ' + chapterPlaceLabel(card.sourcePlace) : '');
      }
      break;
    }
    if (sentence || meaning) clues.set(key, {entry, letters: answer, meaning, sentence, source});
  }
  return [...clues.values()];
}

// Sparse board. Place each new word through a matching letter, leaving space
// beside it and beyond both ends so every continuous run has exactly one clue.
function layout(pool: Clue[]): Word[] {
  const board = new Map<string, Cell>();
  const words: Word[] = [];
  let top = 0, left = 0, bottom = 0, right = 0;

  function place(clue: Clue, row: number, col: number, down: boolean): boolean {
    const dr = down ? 1 : 0, dc = down ? 0 : 1;
    const last = clue.letters.length - 1;
    const endRow = row + dr * last, endCol = col + dc * last;
    if (Math.max(bottom, endRow) - Math.min(top, row) >= 12 ||
        Math.max(right, endCol) - Math.min(left, col) >= 12 ||
        board.has([row - dr, col - dc].join()) || board.has([endRow + dr, endCol + dc].join())) return false;

    const cells: Cell[] = [];
    for (const [i, answer] of clue.letters.entries()) {
      const r = row + dr * i, c = col + dc * i;
      const existing = board.get([r, c].join());
      if (existing) {
        if (existing.answer !== answer || existing.words.some(w => w.down === down)) return false;
        cells.push(existing);
      } else {
        if (board.has([r + dc, c + dr].join()) || board.has([r - dc, c - dr].join())) return false;
        cells.push({row: r, col: c, answer, value: '', words: []});
      }
    }
    const word = {...clue, cells, down, number: 0, solved: false, missed: false, hint: 0};
    words.push(word);
    for (const cell of cells) {
      board.set([cell.row, cell.col].join(), cell);
      cell.words.push(word);
    }
    top = Math.min(top, row);
    left = Math.min(left, col);
    bottom = Math.max(bottom, endRow);
    right = Math.max(right, endCol);
    return true;
  }

  function cross(clue: Clue): boolean {
    for (const cell of board.values()) {
      if (cell.words.length > 1) continue;
      const down = !cell.words[0].down;
      for (const [i, letter] of clue.letters.entries()) {
        if (letter === cell.answer && place(clue, cell.row - (down ? i : 0), cell.col - (down ? 0 : i), down)) return true;
      }
    }
    return false;
  }

  if (pool[0].position) {
    for (const clue of pool) {
      if (clue.position) place(clue, ...clue.position);
    }
  } else {
    place(pool[0], 0, 0, false);
  }
  const remaining = new Set(pool.slice(1));
  while (words.length < 8) {
    const next = [...remaining].find(cross);
    if (!next) break;
    remaining.delete(next);
  }
  let number = 0;
  for (const cell of [...board.values()].sort((a, b) => a.row - b.row || a.col - b.col)) {
    cell.row += 1 - top;
    cell.col += 1 - left;
    for (const word of cell.words) {
      if (cell === word.cells[0]) word.number = cell.number ??= ++number;
    }
  }
  return words.sort((a, b) => a.number - b.number);
}

export function buildGrid(clues: Clue[], day: number): Word[] {
  if (clues.length < 6) return [];
  if (clues[0].position) return layout(clues);
  const offset = day % clues.length;
  const pool = [...clues.slice(offset), ...clues.slice(0, offset)].slice(0, 100);
  let best: Word[] = [];
  for (let i = 0; i < Math.min(10, pool.length) && best.length < 8; i++) {
    const attempt = layout([...pool.slice(i), ...pool.slice(0, i)]);
    if (attempt.length > best.length) best = attempt;
  }
  return best.length >= 6 ? best : [];
}
