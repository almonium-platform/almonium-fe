import {LoadingIndicatorComponent} from '../../shared/loading-indicator/loading-indicator.component';
import {chapterPlaceLabel} from '../../models/chapter-place.model';
import {ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, signal, viewChild} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {of} from 'rxjs';
import {catchError, switchMap} from 'rxjs/operators';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';
import {partOfSpeechLabel} from '../../sections/discover/entry-shape';
import {LanguageNameService} from '../../services/language-name.service';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {varietyRow} from '../../shared/language-varieties';
import {
  SpellGrade, SpellHint, SpellMode, SpellWord, attempt, caughtSpellings, contextParts, gradeFor,
} from './spell-the-sound-rules';
import {SpellTheSoundService} from './spell-the-sound.service';

type Phase = 'loading' | 'unsupported' | 'short' | 'failed' | 'setup' | 'prompt' | 'reveal' | 'done';

interface Result {
  word: SpellWord;
  grade: SpellGrade;
}

const SLOW_RATE = 0.6;
const MODE_KEY = 'spell-the-sound.mode.';
const SAY_KEY = 'spell-the-sound.say-after';

/**
 * /play/spell-the-sound (design T): a word from the deck is shown as its IPA (By eye) or played (By ear) and the
 * learner types the spelling. Two tries a word; the other channel and the meaning are hints, and any help makes a
 * right answer Hard. Each answer is graded on the server as review grades it, and the reveal lays the spelling over
 * the sound with the unusual letter groups tinted.
 */
@Component({
  selector: 'app-spell-the-sound',
  imports: [LoadingIndicatorComponent, RouterLink],
  templateUrl: './spell-the-sound.component.html',
  styleUrl: './spell-the-sound.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpellTheSoundComponent {
  private readonly game = inject(SpellTheSoundService);
  private readonly languageService = inject(TargetLanguageDropdownService);
  private readonly languageNames = inject(LanguageNameService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly input = viewChild<ElementRef<HTMLInputElement>>('spelling');
  private readonly nextButton = viewChild<ElementRef<HTMLButtonElement>>('nextButton');

  protected readonly phase = signal<Phase>('loading');
  protected readonly language = signal<LanguageCode>(LanguageCode.EN);
  protected readonly variety = signal<string | null>(null);
  protected readonly words = signal<SpellWord[]>([]);
  /** Deck words that qualify, and how many a round takes, for the not-enough state. */
  protected readonly have = signal(0);
  protected readonly needed = signal(10);
  protected readonly mode = signal<SpellMode>('eye');
  protected readonly sayAfter = signal(true);

  protected readonly index = signal(0);
  protected readonly value = signal('');
  protected readonly misses = signal(0);
  protected readonly lastMiss = signal('');
  protected readonly nudge = signal(false);
  protected readonly hints = signal<SpellHint[]>([]);
  /** By ear, when the clip and the voice both fail: the word falls back to By eye and nothing is charged. */
  protected readonly earFailed = signal(false);
  private plays = 0;

  protected readonly playing = signal(false);
  protected readonly slow = signal(false);

  protected readonly right = signal(false);
  protected readonly grade = signal<SpellGrade>('GOOD');
  protected readonly typed = signal('');
  protected readonly saveFailed = signal(false);
  protected readonly results = signal<Result[]>([]);

  private audio: HTMLAudioElement | null = null;
  private playToken = 0;

  protected readonly languageName = computed(() => this.languageNames.getLanguageName(this.language()));
  protected readonly varietyLabel = computed(() => {
    const tag = this.variety();
    return varietyRow(this.language())?.varieties.find(variety => variety.tag === tag)?.label ?? '';
  });
  protected readonly word = computed(() => this.words()[this.index()] ?? null);
  protected readonly lexiconLanguage = computed(() => this.language().toLowerCase());
  protected readonly byEye = computed(() => this.mode() === 'eye' || this.earFailed());
  protected readonly homophone = computed(() => this.word()?.homophones[0] ?? null);
  protected readonly showIpa = computed(() => this.byEye() || this.hints().includes('ipa'));
  /** A word that shares its sound with another shows its meaning from the start, at no cost. */
  protected readonly showMeaning = computed(() => this.homophone() !== null || this.hints().includes('meaning'));
  protected readonly heard = computed(() => this.hints().includes('hear'));
  protected readonly helped = computed(() => this.misses() > 0 || this.hints().length > 0);
  protected readonly posLabel = computed(() => partOfSpeechLabel(this.word()?.pos ?? null));
  protected readonly context = computed(() => contextParts(this.word()?.context ?? null, this.word()?.contextWord ?? null));
  protected readonly source = computed(() => {
    const word = this.word();
    if (!word?.sourceBookTitle) return '';
    return word.sourcePlace ? `${word.sourceBookTitle} · ${chapterPlaceLabel(word.sourcePlace)}` : word.sourceBookTitle;
  });
  protected readonly lastOfRound = computed(() => this.index() + 1 >= this.words().length);

  protected readonly progressLabel = computed(() => {
    switch (this.phase()) {
      case 'prompt':
      case 'reveal':
        return $localize`${this.index() + 1}:current: of ${this.words().length}:total: · counts as review`;
      case 'done':
        return $localize`round finished`;
      default:
        return this.varietyLabel() ? `${this.languageName()} · ${this.varietyLabel()}` : this.languageName();
    }
  });

  protected readonly modeLine = computed(() => this.mode() === 'eye'
    ? $localize`You read the transcription. Hearing the word is a hint.`
    : $localize`You hear the word. Seeing the transcription is a hint.`);

  protected readonly roundLine = computed(() => {
    const count = this.words().length;
    const minutes = Math.max(1, Math.round(count * 0.3));
    return $localize`${count}:count: words · about ${minutes}:minutes: minutes · counts as review`;
  });

  protected readonly hintNote = computed(() => {
    if (this.hints().length > 0) return $localize`Hint used. This one counts as Hard.`;
    if (this.misses() > 0) return $localize`Second try. This one counts as Hard.`;
    return $localize`A hint lowers the grade.`;
  });

  protected readonly gradeNote = computed(() => {
    switch (this.grade()) {
      case 'GOOD':
        return $localize`Counted as Good.`;
      case 'HARD':
        return $localize`Counted as Hard: you had help.`;
      default:
        return $localize`Counted as Again. It comes back in review today.`;
    }
  });

  protected readonly score = computed(() => {
    const results = this.results();
    const spelled = results.filter(result => result.grade !== 'AGAIN').length;
    const good = results.filter(result => result.grade === 'GOOD').length;
    return {
      title: $localize`${spelled}:spelled: of ${results.length}:total: spelled`,
      note: good === results.length ? $localize`All of them without help.` : $localize`${good}:good: without help.`,
    };
  });
  protected readonly caught = computed(() =>
    caughtSpellings(this.results().filter(result => result.grade !== 'GOOD').map(result => result.word)));
  protected readonly footNote = computed(() => this.results().some(result => result.grade === 'AGAIN')
    ? $localize`The words you missed come back in review today.`
    : $localize`Review today will skip these ${this.results().length}:count:.`);

  constructor() {
    this.languageService.currentLanguage$.pipe(
      switchMap(language => {
        this.stopPlaying();
        this.phase.set('loading');
        this.language.set(language);
        this.mode.set(stored(MODE_KEY + language) === 'ear' ? 'ear' : 'eye');
        this.sayAfter.set(stored(SAY_KEY) !== 'off');
        return this.game.status(language).pipe(
          switchMap(status => {
            this.variety.set(status.variety);
            this.have.set(status.words);
            this.needed.set(status.needed);
            if (!status.supported) return of('unsupported' as const);
            if (status.words < status.needed) return of('short' as const);
            return this.game.round(language);
          }),
          catchError(() => of('failed' as const)),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(round => {
      if (typeof round === 'string') {
        this.phase.set(round);
        return;
      }
      this.variety.set(round.variety);
      this.words.set(round.words);
      this.phase.set(round.words.length > 0 ? 'setup' : 'short');
    });
    this.destroyRef.onDestroy(() => this.stopPlaying());
  }

  protected pickMode(mode: SpellMode): void {
    this.mode.set(mode);
    store(MODE_KEY + this.language(), mode);
  }

  protected toggleSayAfter(): void {
    this.sayAfter.update(on => !on);
    store(SAY_KEY, this.sayAfter() ? 'on' : 'off');
  }

  protected start(): void {
    this.results.set([]);
    this.ask(0);
  }

  protected onInput(event: Event): void {
    this.value.set((event.target as HTMLInputElement).value);
  }

  protected check(): void {
    const word = this.word();
    if (this.phase() !== 'prompt' || !word) return;
    const typed = this.value();
    switch (attempt(typed, word)) {
      case 'empty':
        return;
      case 'right':
        this.finish(true, typed);
        return;
      case 'homophone':
        // The other word of the pair is not a miss: it uses no try and changes no grade.
        this.nudge.set(true);
        this.clearField();
        return;
      case 'wrong':
        if (this.misses() === 0) {
          this.misses.set(1);
          this.lastMiss.set(typed.trim());
          this.nudge.set(false);
          this.clearField();
          return;
        }
        this.finish(false, typed);
    }
  }

  /** The speaker by the IPA: a hint By eye (paid once, then free), always free By ear. Alternates normal and slow. */
  protected hear(): void {
    const word = this.word();
    if (!word) return;
    if (this.mode() === 'eye' && this.phase() === 'prompt' && !this.heard()) this.useHint('hear');
    this.speak(word, this.plays % 2 === 1);
    this.plays++;
  }

  protected replay(): void {
    const word = this.word();
    if (word) this.speak(word, false);
  }

  protected revealIpa(): void {
    this.useHint('ipa');
  }

  protected revealMeaning(): void {
    this.useHint('meaning');
  }

  protected next(): void {
    if (this.lastOfRound()) {
      this.stopPlaying();
      this.phase.set('done');
      return;
    }
    this.ask(this.index() + 1);
  }

  /** A fresh round: words just graded are no longer due, so the server picks the next ones. */
  protected again(): void {
    this.phase.set('loading');
    this.game.round(this.language()).pipe(
      catchError(() => of(null)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(round => {
      if (!round) {
        this.phase.set('failed');
        return;
      }
      this.words.set(round.words);
      this.phase.set(round.words.length > 0 ? 'setup' : 'short');
    });
  }

  protected cellSound(sound: string): string {
    return sound || '–';
  }

  private ask(index: number): void {
    this.index.set(index);
    this.value.set('');
    this.misses.set(0);
    this.lastMiss.set('');
    this.nudge.set(false);
    this.hints.set([]);
    this.earFailed.set(false);
    this.saveFailed.set(false);
    this.plays = 0;
    this.stopPlaying();
    this.phase.set('prompt');
    const word = this.word();
    if (this.mode() === 'ear' && word) {
      this.speak(word, false);
      this.plays = 1;
    }
    this.focusInput();
  }

  private useHint(hint: SpellHint): void {
    if (!this.hints().includes(hint)) this.hints.update(hints => [...hints, hint]);
  }

  private finish(right: boolean, typed: string): void {
    const word = this.word();
    if (!word) return;
    const secondTry = this.misses() > 0;
    const hints = this.hints();
    const grade = gradeFor(right, secondTry, hints);
    this.right.set(right);
    this.grade.set(grade);
    this.typed.set(typed.trim());
    this.results.update(results => [...results, {word, grade}]);
    this.phase.set('reveal');
    if (this.sayAfter()) this.speak(word, false);
    setTimeout(() => this.nextButton()?.nativeElement.focus({preventScroll: true}));
    const position = this.results().length - 1;
    this.game.answer(word.itemId, typed.trim(), secondTry, hints).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      // The server grades from the same rules; should it see the answer differently, its grade is the one kept.
      next: result => {
        this.results.update(results => results.map((item, at) => at === position ? {...item, grade: result.grade} : item));
        if (this.index() === position && this.phase() === 'reveal') {
          this.grade.set(result.grade);
          this.right.set(result.right);
        }
      },
      error: () => this.saveFailed.set(true),
    });
  }

  /** Empties the field. The bound value is still '' while the learner types, so the element is cleared itself. */
  private clearField(): void {
    this.value.set('');
    const input = this.input()?.nativeElement;
    if (input) input.value = '';
    this.focusInput();
  }

  private focusInput(): void {
    setTimeout(() => this.input()?.nativeElement.focus({preventScroll: true}));
  }

  /** The word's recording, or the browser's voice in the variety without one; a newer play silences an older one. */
  private speak(word: SpellWord, slow: boolean): void {
    this.stopPlaying();
    const token = ++this.playToken;
    this.playing.set(true);
    this.slow.set(slow);
    const done = () => {
      if (this.playToken !== token) return;
      this.playing.set(false);
      this.slow.set(false);
    };
    // An older play cut short by a newer one reports an error too; only the current play's failure counts.
    const failed = () => {
      if (this.playToken !== token) return;
      done();
      if (this.mode() === 'ear' && this.phase() === 'prompt') this.earFailed.set(true);
    };
    const synthesise = () => {
      const synthesis = typeof window === 'undefined' ? undefined : window.speechSynthesis;
      if (!synthesis || typeof SpeechSynthesisUtterance === 'undefined') {
        failed();
        return;
      }
      const utterance = new SpeechSynthesisUtterance(word.accepted[0] ?? '');
      utterance.lang = this.variety() ?? this.lexiconLanguage();
      utterance.rate = slow ? SLOW_RATE : 1;
      utterance.onstart = () => {
        if (this.playToken !== token) synthesis.cancel();
      };
      utterance.onend = done;
      utterance.onerror = failed;
      synthesis.speak(utterance);
    };
    if (!word.clipUrl) {
      synthesise();
      return;
    }
    const audio = this.audio = new Audio(`${AppConstants.API_URL}${word.clipUrl}`);
    audio.playbackRate = slow ? SLOW_RATE : 1;
    audio.onended = done;
    audio.play().catch((error: unknown) => {
      if (this.playToken === token && !(error instanceof DOMException && error.name === 'AbortError')) synthesise();
    });
  }

  private stopPlaying(): void {
    this.playToken++;
    this.audio?.pause();
    this.audio = null;
    this.playing.set(false);
    this.slow.set(false);
    try {
      window.speechSynthesis?.cancel();
    } catch {
      // No synthesis in this browser: nothing is speaking.
    }
  }
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the choice holds for this visit only.
  }
}
