import {buildGrid, Cell, Clue, letters, Word} from './crossword';

export class Round {
  readonly words: Word[];
  readonly cells: Cell[];
  readonly columns: number;
  readonly rows: number;
  readonly groups: Word[][];
  active: Word;
  cursor!: Cell;
  private blanks: Cell[] = [];
  private typed = '';
  started = Date.now();
  elapsed = 0;

  constructor(readonly clues: Clue[], readonly language: string, day: number) {
    this.words = buildGrid(clues, day);
    this.cells = [...new Set(this.words.flatMap(word => word.cells))];
    this.rows = Math.max(...this.cells.map(cell => cell.row));
    this.columns = Math.max(...this.cells.map(cell => cell.col));
    this.groups = [false, true].map(down => this.words.filter(word => word.down === down));
    this.active = this.groups[0][0];
    if (this.active) this.select(this.active);
  }

  get solved() { return this.words.filter(word => word.solved).length; }
  get clean() { return this.words.filter(word => !word.missed && !word.hint).length; }
  get done() { return this.solved === this.words.length; }
  get wrong() { return !this.active.solved && this.active.cells.every(cell => cell.value); }
  get confused() {
    const guess = this.active.cells.map(cell => cell.value).join('');
    return this.clues.find(clue => clue.letters.join('') === guess);
  }

  locked(cell: Cell) { return cell.words.some(word => word.solved); }

  select(word: Word, cell?: Cell) {
    this.active = word;
    this.blanks = word.cells.filter(c => !c.value);
    this.typed = '';
    const first = word.cells.find(c => !this.locked(c));
    this.cursor = cell ?? (this.blanks[0] === first ? word.cells[0] : this.blanks[0]) ?? first ?? word.cells[0];
    if (this.cursor !== word.cells[0] && this.cursor !== this.blanks[0]) this.blanks = [];
  }

  pick(cell: Cell) {
    const current = cell.words.includes(this.active);
    if (current && cell === this.cursor && cell.words.length > 1) {
      this.select(cell.words.find(word => word !== this.active) ?? this.active, cell);
      return;
    }
    const other = cell.words.find(word => word !== this.active && !word.solved);
    this.select(current && !this.active.solved ? this.active : other ?? cell.words[0], cell);
  }

  next(back = false) {
    const i = this.words.indexOf(this.active);
    const cycle = [...this.words.slice(i + 1), ...this.words.slice(0, i)];
    this.select((back ? cycle.reverse() : cycle).find(word => !word.solved) ?? this.active);
  }

  move(key: string) {
    const down = key === 'ArrowUp' || key === 'ArrowDown';
    const step = key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 1;
    const word = this.cursor.words.find(w => w.down === down);
    if (word) this.select(word, word.cells[word.cells.indexOf(this.cursor) + step] ?? this.cursor);
  }

  erase(back: boolean) {
    if (this.active.solved) return;
    if (back && (!this.cursor.value || this.locked(this.cursor))) {
      const previous = this.active.cells.slice(0, this.active.cells.indexOf(this.cursor)).reverse().find(c => !this.locked(c));
      if (previous) this.cursor = previous;
    }
    if (!this.locked(this.cursor)) this.cursor.value = '';
    this.select(this.active, this.cursor);
  }

  type(text: string) {
    const word = this.active;
    if (word.solved) return;
    if (this.wrong && this.cursor === word.cells.at(-1)) {
      for (const cell of word.cells) {
        if (!this.locked(cell)) cell.value = '';
      }
      this.select(word);
    }
    for (const letter of letters(text, this.language)) {
      if (!/^\p{L}$/u.test(letter)) continue;
      // A player may type the entire answer or only missing letters. In STREET
      // with the first E already crossed, the next E could mean either one.
      // Resolve that ambiguity only when the complete blanks-only answer fits.
      this.typed += letter;
      if (this.typed === this.blanks.map(c => c.answer).join('')) {
        for (const cell of this.blanks) cell.value = cell.answer;
        this.check();
        break;
      }
      const i = word.cells.indexOf(this.cursor);
      if (!this.locked(this.cursor)) this.cursor.value = letter;
      else if (letter !== this.cursor.answer) {
        const empty = word.cells.slice(i + 1).find(c => !this.locked(c));
        if (!empty) return;
        this.cursor = empty;
        empty.value = letter;
      }
      const next = word.cells[word.cells.indexOf(this.cursor) + 1];
      if (next) this.cursor = next;
      this.check();
      if (word.solved) break;
    }
  }

  hint(level: number) {
    const word = this.active;
    word.hint = Math.max(word.hint, level);
    if (level === 1) return;
    for (const cell of level === 2 ? word.cells.slice(0, 1) : word.cells) cell.value = cell.answer;
    this.select(word);
    this.check();
  }

  check() {
    for (const word of this.words) {
      if (word.cells.every(cell => cell.value === cell.answer)) word.solved = true;
    }
    if (this.wrong) this.active.missed = true;
    if (this.done) this.elapsed = Math.round((Date.now() - this.started) / 1000);
    else if (this.active.solved) this.next();
  }
}
