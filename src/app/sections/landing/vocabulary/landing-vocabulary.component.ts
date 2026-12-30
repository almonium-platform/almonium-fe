import {
  afterNextRender, ChangeDetectionStrategy, Component, computed, DestroyRef, effect, ElementRef, inject, signal, untracked,
} from '@angular/core';
import {RouterLink} from '@angular/router';
import {SharedLucideIconsModule} from '../../../shared/shared-lucide-icons.module';
import {BookCoverComponent} from '../../read/book-cover/book-cover.component';
import {KNOWN_PERCENT, roundWords} from '../../read/vocabulary-profile';

// English languageVariants[].vocabulary.wordsFor95 from /v1/public/books/{original}, 30 Dec 2026.
// Keep the examples available without fetching five book records on the landing page.
function example(work: string, title: string, author: string, b1: number, b2: number, c1: number, original = work + '-en-original') {
  return {
    work, title, author,
    reduction: Math.round(100 * (1 - b1 / c1)),
    editions: [
      {level: 'B1', label: $localize`Adapted`, slug: original + '-b1', words: roundWords(b1)},
      {level: 'B2', label: $localize`Adapted`, slug: original + '-b2', words: roundWords(b2)},
      {level: 'C1', label: $localize`Original`, slug: original, words: roundWords(c1)},
    ],
  };
}

const books = [
  example('shelley-frankenstein', 'Frankenstein', 'Mary Shelley', 3711, 6922, 11685, 'shelley-frankenstein-en-orig'),
  example('the-legend-of-sleepy-hollow', 'The Legend of Sleepy Hollow', 'Washington Irving', 5746, 11984, 20747),
  example('white-fang', 'White Fang', 'Jack London', 4230, 7813, 12634),
  example('the-prince-and-the-pauper', 'The Prince and the Pauper', 'Mark Twain', 4158, 7335, 15056),
  example('the-island-of-doctor-moreau', 'The Island of Doctor Moreau', 'H. G. Wells', 4403, 8625, 13005),
];
const scale = Math.max(...books.flatMap(book => book.editions.map(edition => edition.words)));
const numbers = new Intl.NumberFormat();

@Component({
  selector: 'app-landing-vocabulary',
  imports: [RouterLink, BookCoverComponent, SharedLucideIconsModule],
  templateUrl: './landing-vocabulary.component.html',
  styleUrl: './landing-vocabulary.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LandingVocabularyComponent {
  protected readonly knownPercent = KNOWN_PERCENT;
  protected readonly total = books.length;
  protected readonly index = signal(0);
  protected readonly book = computed(() => books[this.index()]);
  protected readonly playback = signal<'auto' | 'paused' | 'manual'>('auto');
  protected readonly paused = computed(() => this.playback() !== 'auto');
  protected readonly hovered = signal(false);
  protected readonly reduced = signal(false);
  private readonly visible = signal(false);
  protected readonly rotating = computed(() => this.visible() && !this.reduced() && !this.paused() && !this.hovered());
  protected readonly intervalMs = 5000;
  private readonly counts = signal([0, 0, 0]);
  protected readonly rows = computed(() => this.book().editions.map((edition, i) => ({
    ...edition, width: this.counts()[i] / scale * 100, count: numbers.format(this.counts()[i]),
  })));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const motion = matchMedia('(prefers-reduced-motion: reduce)');
      const updateMotion = () => this.reduced.set(motion.matches);
      updateMotion();
      motion.addEventListener('change', updateMotion);
      destroy.onDestroy(() => motion.removeEventListener('change', updateMotion));
      if (typeof IntersectionObserver === 'undefined') {
        this.visible.set(true);
        return;
      }
      const observer = new IntersectionObserver(([entry]) => {
        this.visible.set(entry.intersectionRatio >= .35);
      }, {threshold: .35});
      observer.observe(host.nativeElement);
      destroy.onDestroy(() => observer.disconnect());
    });

    effect(cleanup => {
      if (!this.rotating()) return;
      const timer = setInterval(() => this.advance(1), this.intervalMs);
      cleanup(() => clearInterval(timer));
    });

    // Keep bars and counters in step, including when someone skips ahead mid-transition.
    effect(cleanup => {
      const target = this.book().editions.map(row => row.words);
      if (this.reduced() || this.playback() === 'paused') {
        this.counts.set(target);
        return;
      }
      if (!this.visible()) return;
      const start = untracked(this.counts);
      if (target.every((words, i) => words === start[i])) return;
      const since = performance.now();
      let frame: number;
      const tick = (now: number) => {
        const progress = 1 - (1 - Math.min(1, Math.max(0, now - since) / 750)) ** 3;
        this.counts.set(target.map((words, i) => Math.round(start[i] + (words - start[i]) * progress)));
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
      cleanup(() => cancelAnimationFrame(frame));
    });
  }

  protected toggle(): void {
    if (this.paused()) {
      this.hovered.set(false);
      this.advance(1);
      this.playback.set('auto');
    } else {
      this.playback.set('paused');
    }
  }

  protected move(direction: number): void {
    this.playback.set('manual');
    this.advance(direction);
  }

  private advance(direction: number): void {
    this.index.update(i => (i + direction + books.length) % books.length);
  }
}
