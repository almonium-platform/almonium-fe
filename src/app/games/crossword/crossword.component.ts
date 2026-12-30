import {ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, inject, viewChild} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {EmblemComponent} from '../../shared/emblem/emblem.component';
import {practiceDeck} from '../practice-deck';
import {Cell, cluesFor, Word} from './crossword';
import {Round} from './round';
import {sample} from './sample';

@Component({
  selector: 'app-crossword',
  imports: [RouterLink, EmblemComponent],
  templateUrl: './crossword.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrls: ['../practice.less', './crossword.component.less'],
})
export class CrosswordComponent {
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('keyboard');
  private readonly change = inject(ChangeDetectorRef);
  private key = '';
  private signature = '';
  protected round?: Round;
  protected isSample = false;
  protected failed = false;
  protected canSave = true;
  protected readonly directions = [$localize`Across`, $localize`Down`];

  constructor() {
    practiceDeck().pipe(takeUntilDestroyed()).subscribe(deck => {
      this.change.markForCheck();
      this.round = undefined;
      if (!deck) return;
      const today = new Date();
      const day = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 86400000;
      const clues = cluesFor(deck.cards ?? [], deck.language);
      const grid = new Round(clues, deck.language, day);
      this.failed = !deck.cards;
      this.isSample = !grid.words.length;
      this.round = this.isSample ? new Round(sample, 'FR', 0) : grid;
      this.key = `crossword.${deck.userId}.${deck.language}.${this.isSample ? 'sample' : 'deck'}`;
      this.signature = JSON.stringify([day, ...this.round.words.map(w => w.entry)]);
      this.restore(this.round);
    });
  }

  protected get confusion() {
    const game = this.round;
    if (!game?.wrong) return null;
    if (this.isSample && game.active.cells.map(c => c.value).join('') === 'ENTENDRE') {
      return {entry: 'entendre', meaning: 'to hear'};
    }
    return game.confused;
  }

  protected select(round: Round, word: Word) {
    round.select(word);
    this.focus();
  }

  protected pick(round: Round, cell: Cell) {
    round.pick(cell);
    this.focus();
  }

  protected hint(round: Round, level: number) {
    round.hint(level);
    this.save(round);
    this.focus();
  }

  protected restart(round: Round) {
    round.cells.forEach(cell => cell.value = '');
    round.words.forEach(word => {
      word.hint = 0;
      word.solved = word.missed = false;
    });
    round.started = Date.now();
    round.select(round.groups[0][0]);
    this.save(round);
  }

  private focus() {
    this.input()?.nativeElement.focus({preventScroll: true});
  }

  protected type(round: Round, input: HTMLInputElement) {
    round.type(input.value);
    input.value = '';
    this.save(round);
  }

  protected keydown(round: Round, event: KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key;
    if (key === 'Backspace' || key === 'Delete') round.erase(key === 'Backspace');
    else if (key === 'Enter' || key === 'Tab') {
      const open = round.words.filter(w => !w.solved);
      if (key === 'Tab' && round.active === (event.shiftKey ? open[0] : open.at(-1))) return;
      round.next(event.shiftKey);
    } else if (key === ' ') round.pick(round.cursor);
    else if (key.startsWith('Arrow')) round.move(key);
    else return;
    event.preventDefault();
    this.save(round);
  }

  private save(round: Round) {
    try {
      sessionStorage.setItem(this.key, JSON.stringify({
        signature: this.signature, started: round.started, elapsed: round.elapsed,
        values: round.cells.map(c => c.value),
        hints: round.words.map(w => w.hint), missed: round.words.map(w => w.missed),
      }));
    } catch { this.canSave = false; }
  }

  private restore(round: Round) {
    try {
      const data = JSON.parse(sessionStorage.getItem(this.key) ?? 'null') as {
        signature: string; started: number; elapsed: number; values: string[]; hints: number[]; missed: boolean[];
      } | null;
      if (data?.signature !== this.signature || data.values.length !== round.cells.length) return;
      round.started = data.started;
      round.cells.forEach((cell, i) => cell.value = data.values[i]);
      round.words.forEach((word, i) => {
        word.hint = data.hints[i];
        word.missed = data.missed[i];
      });
      round.check();
      if (round.done) round.elapsed = data.elapsed;
      else round.select(round.active);
    } catch { this.canSave = false; }
  }
}
