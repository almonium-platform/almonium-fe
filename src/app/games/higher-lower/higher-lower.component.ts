import {LoadingIndicatorComponent} from '../../shared/loading-indicator/loading-indicator.component';
import {ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, computed, inject, signal, viewChild} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {combineLatest, of} from 'rxjs';
import {catchError, switchMap} from 'rxjs/operators';
import {LanguageCode} from '../../models/language.enum';
import {UserInfo} from '../../models/userinfo.model';
import {LanguageNameService} from '../../services/language-name.service';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {UserInfoService} from '../../services/user-info.service';
import {
  HigherLowerWord, countingFigure, formatFigure, formatRank, pickFirst, pickNext, ratioPhrase, scalePosition,
} from './higher-lower-rules';
import {HigherLowerService} from './higher-lower.service';

type Phase = 'loading' | 'unavailable' | 'ask' | 'reveal' | 'done';
type Answer = 'higher' | 'lower';

/** A batch smaller than this cannot hold a run worth playing. */
const MIN_BATCH = 12;
const COUNT_MS = 750;
/** A run longer than this shows its top and bottom six with a row to show the rest. */
const LIST_FOLD = 12;

/**
 * /play/higher-lower: two words, the upper one with its uses per million words, and the reader says whether the
 * lower one turns up more or less often. A right answer keeps the run going and the placed word becomes the next one
 * to beat; the first miss ends the run. Nothing is graded and the deck is untouched; a signed-in reader's best run
 * per language is kept.
 */
@Component({
  selector: 'app-higher-lower',
  imports: [LoadingIndicatorComponent, RouterLink],
  templateUrl: './higher-lower.component.html',
  styleUrl: './higher-lower.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HigherLowerComponent {
  private readonly game = inject(HigherLowerService);
  private readonly userInfoService = inject(UserInfoService);
  private readonly languageService = inject(TargetLanguageDropdownService);
  private readonly languageNames = inject(LanguageNameService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly nextButton = viewChild<ElementRef<HTMLButtonElement>>('nextButton');
  private readonly card = viewChild<ElementRef<HTMLElement>>('card');

  protected readonly phase = signal<Phase>('loading');
  protected readonly language = signal<LanguageCode>(LanguageCode.EN);
  protected readonly signedIn = signal(false);
  /** The stored best as it stood when the run began; the header keeps it until the run ends. */
  protected readonly best = signal<number | null>(null);
  protected readonly previousBest = signal<number | null>(null);
  protected readonly known = signal<HigherLowerWord | null>(null);
  protected readonly placing = signal<HigherLowerWord | null>(null);
  protected readonly answer = signal<Answer | null>(null);
  protected readonly right = signal(false);
  protected readonly run = signal(0);
  /** Count progress of the reveal, 0 to 1. */
  protected readonly progress = signal(1);
  protected readonly placed = signal<HigherLowerWord[]>([]);
  protected readonly missed = signal<string | null>(null);
  protected readonly showAll = signal(false);

  private pool: HigherLowerWord[] = [];
  private used = new Set<string>();
  private frame = 0;

  protected readonly languageName = computed(() => this.languageNames.getLanguageName(this.language()));
  protected readonly discoverLanguage = computed(() => this.language().toLowerCase());
  protected readonly settled = computed(() => this.phase() === 'reveal' && this.progress() >= 1);
  protected readonly lastOfRun = computed(() => !this.right());

  protected readonly knownFigure = computed(() => formatFigure(this.known()?.perMillion ?? 0));
  protected readonly placingFigure = computed(() => {
    const known = this.known();
    const placing = this.placing();
    if (!known || !placing) return '';
    return formatFigure(countingFigure(known.perMillion, placing.perMillion, this.progress()));
  });
  protected readonly knownPosition = computed(() => scalePosition(this.known()?.perMillion ?? 1));
  protected readonly placingPosition = computed(() => {
    const known = this.known();
    const placing = this.placing();
    if (!known || !placing) return 0;
    return scalePosition(countingFigure(known.perMillion, placing.perMillion, this.progress()));
  });

  protected readonly comparison = computed(() => {
    const known = this.known();
    const placing = this.placing();
    if (!known || !placing) return null;
    const [more, less] = placing.perMillion > known.perMillion ? [placing, known] : [known, placing];
    return {
      more: more.headword,
      less: less.headword,
      ratio: ratioPhrase(more.perMillion / less.perMillion),
      figure: formatFigure(placing.perMillion),
      rank: formatRank(placing.rank),
    };
  });

  /** The line beside the chip: "A new best." only on the answer that passes the stored best. */
  protected readonly chipNote = computed(() => {
    if (this.right()) {
      const best = this.best();
      return best !== null && this.run() === best + 1 ? $localize`A new best.` : '';
    }
    return this.answer() === 'higher'
      ? $localize`You said higher. The run ends at ${this.run()}:run:.`
      : $localize`You said lower. The run ends at ${this.run()}:run:.`;
  });

  protected readonly progressLabel = computed(() => this.phase() === 'done'
    ? $localize`${this.languageName()}:language: · run finished`
    : $localize`${this.languageName()}:language: · run of ${this.run()}:run:`);

  protected readonly scoreNote = computed(() => {
    const previous = this.previousBest();
    const best = this.best();
    if (!this.signedIn() || previous === null || best === null) return '';
    return this.run() > previous
      ? $localize`Your best in ${this.languageName()}:language:. The last was ${previous}:previous:.`
      : $localize`Your best in ${this.languageName()}:language: is ${best}:best:.`;
  });

  /** Every word of the run, most used first; a long run folds its middle away until asked. */
  protected readonly rows = computed(() => {
    const sorted = [...this.placed()].sort((a, b) => b.perMillion - a.perMillion)
      .map(word => ({word, figure: formatFigure(word.perMillion), missed: word.headword === this.missed()}));
    if (sorted.length <= LIST_FOLD || this.showAll()) return {top: sorted, bottom: [], hidden: 0};
    return {top: sorted.slice(0, 6), bottom: sorted.slice(-6), hidden: sorted.length};
  });

  constructor() {
    combineLatest([this.userInfoService.loadUserInfo(), this.languageService.currentLanguage$]).pipe(
      switchMap(([user, language]) => {
        this.cancelCount();
        this.phase.set('loading');
        this.language.set(language);
        this.signedIn.set(user !== null);
        return combineLatest([
          this.game.words(language, meaningLanguage(user, language)).pipe(catchError(() => of([]))),
          user ? this.game.bests().pipe(catchError(() => of({}))) : of({}),
        ]);
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(([words, bests]) => {
      this.pool = words;
      this.best.set((bests as Partial<Record<LanguageCode, number>>)[this.language()] ?? null);
      this.start();
    });
    this.destroyRef.onDestroy(() => this.cancelCount());
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(event: KeyboardEvent): void {
    if (this.phase() !== 'ask' || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.choose('higher');
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.choose('lower');
    }
  }

  protected choose(answer: Answer): void {
    const known = this.known();
    const placing = this.placing();
    if (this.phase() !== 'ask' || !known || !placing) return;
    const right = (answer === 'higher') === (placing.perMillion > known.perMillion);
    this.answer.set(answer);
    this.right.set(right);
    if (right) this.run.update(run => run + 1);
    else this.missed.set(placing.headword);
    this.phase.set('reveal');
    this.count();
  }

  protected next(): void {
    if (!this.settled()) return;
    if (!this.right()) {
      this.finish();
      return;
    }
    const known = this.placing()!;
    const placing = pickNext(known, this.run() + 1, this.pool, this.used);
    if (!placing) {
      this.finish();
      return;
    }
    this.used.add(placing.headword);
    this.known.set(known);
    this.placing.set(placing);
    this.placed.update(words => [...words, placing]);
    this.answer.set(null);
    this.phase.set('ask');
    this.focusCard();
  }

  protected again(): void {
    this.start();
    this.focusCard();
  }

  private start(): void {
    this.used = new Set();
    this.run.set(0);
    this.missed.set(null);
    this.answer.set(null);
    this.showAll.set(false);
    this.previousBest.set(null);
    this.progress.set(1);
    const known = pickFirst(this.pool);
    const placing = known && pickNext(known, 1, this.pool, new Set([known.headword]));
    if (this.pool.length < MIN_BATCH || !known || !placing) {
      this.phase.set('unavailable');
      return;
    }
    this.used.add(known.headword).add(placing.headword);
    this.known.set(known);
    this.placing.set(placing);
    this.placed.set([known, placing]);
    this.phase.set('ask');
  }

  private finish(): void {
    const best = this.best();
    this.previousBest.set(best);
    this.phase.set('done');
    if (!this.signedIn()) return;
    this.best.set(Math.max(best ?? 0, this.run()));
    this.game.record(this.language(), this.run()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => {
        this.best.set(result.best);
        this.previousBest.set(result.previousBest);
      },
      error: () => undefined,
    });
  }

  /** The blank counts from the known figure to the real one, then the verdict appears and focus goes to Next. */
  private count(): void {
    this.cancelCount();
    if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.settle();
      return;
    }
    this.progress.set(0);
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / COUNT_MS);
      this.progress.set(progress);
      if (progress < 1) this.frame = requestAnimationFrame(step);
      else this.settle();
    };
    this.frame = requestAnimationFrame(step);
  }

  private settle(): void {
    this.progress.set(1);
    queueMicrotask(() => setTimeout(() => this.nextButton()?.nativeElement.focus({preventScroll: true})));
  }

  private cancelCount(): void {
    if (this.frame && typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private focusCard(): void {
    setTimeout(() => this.card()?.nativeElement.focus({preventScroll: true}));
  }
}

/** Meanings in the reader's own language: a fluent one other than the language played, else the server decides. */
function meaningLanguage(user: UserInfo | null, language: LanguageCode): LanguageCode | null {
  return user?.fluentLangs.find(fluent => fluent !== language) ?? null;
}
