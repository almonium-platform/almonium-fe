import {ChangeDetectionStrategy, Component, DestroyRef, OnChanges, inject, input, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import type {QuizPlay} from './quiz-play';
import {Subscription, from, of, switchMap, map} from 'rxjs';
import {LanguageNameService} from '../../services/language-name.service';
import {SharedLinkService} from '../shared-link/shared-link.service';
import {QuizLink, QuizQuestion, quizAnswer} from './chat-embed';

@Component({
  selector: 'app-chat-quiz',
  host: {'(click)': '$event.stopPropagation()'},
  templateUrl: './chat-quiz.component.html',
  styleUrl: './chat-quiz.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatQuizComponent implements OnChanges {
  readonly link = input.required<QuizLink>();
  readonly play = input<QuizPlay>();
  readonly preview = input<QuizQuestion>();
  private readonly shares = inject(SharedLinkService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly friend = $localize`Your friend`;
  protected readonly languages = inject(LanguageNameService);
  protected readonly question = signal<QuizQuestion | null | undefined>(undefined);
  protected readonly picked = signal('');
  protected readonly answer = signal('');
  protected readonly note = signal('');
  protected readonly saveState = signal<'idle' | 'saving' | 'held' | 'added'>('idle');
  private round = '';
  private requests = new Subscription();

  ngOnChanges(): void {
    // Stream also updates a message for reads and reactions. Only an edited link starts a new round.
    const round = [this.link().url, this.play()?.messageId, this.play()?.sent].join('|');
    if (this.round === round) {
      this.restore();
      return;
    }
    this.round = round;
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.question.set(this.preview());
    this.picked.set('');
    this.answer.set('');
    this.note.set('');
    this.saveState.set('idle');
    if (this.preview()) return;
    this.requests.add(this.shares.quiz(this.link()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: question => {
        this.question.set(question);
        this.restore();
      },
      error: () => this.question.set(null),
    }));
  }

  private restore(): void {
    const choice = this.play()?.reply?.choice;
    if (choice && choice !== this.picked() && this.question()) this.check(choice);
  }

  protected choose(choice: string): void {
    const play = this.play();
    if (this.preview() || this.picked() || play?.sent || play?.reply) return;
    this.check(choice, play);
  }

  private check(choice: string, submit?: QuizPlay): void {
    const question = this.question();
    if (!question) return;
    this.picked.set(choice);
    this.note.set('');
    this.requests.add(this.shares.previewCard(this.link().id).pipe(
      switchMap(({word}) => {
        const answer = quizAnswer(question, word);
        if (!answer || !submit) return of(answer);
        return from(submit.submit(choice)).pipe(map(() => answer));
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: answer => {
        if (answer) this.answer.set(answer);
        else this.question.set(null);
      },
      error: () => {
        this.picked.set('');
        this.note.set(submit ? $localize`Could not send your answer. Tap a choice to retry.`
          : this.play()?.reply ? $localize`Could not check the saved answer.` : $localize`Could not check your answer. Try again.`);
      },
    }));
  }

  protected keep(): void {
    if (!this.answer() || this.saveState() !== 'idle') return;
    this.saveState.set('saving');
    this.note.set('');
    this.requests.add(this.shares.addCard(this.link().id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => this.saveState.set(result.added ? 'added' : 'held'),
      error: () => {
        this.saveState.set('idle');
        this.note.set($localize`Could not save. Open the card to check your learning language.`);
      },
    }));
  }
}
