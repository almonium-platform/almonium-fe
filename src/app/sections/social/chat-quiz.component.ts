import {ChangeDetectionStrategy, Component, DestroyRef, OnChanges, inject, input, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {Subscription} from 'rxjs';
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
  readonly preview = input<QuizQuestion>();
  private readonly shares = inject(SharedLinkService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly languages = inject(LanguageNameService);
  protected readonly question = signal<QuizQuestion | null | undefined>(undefined);
  protected readonly picked = signal('');
  protected readonly answer = signal('');
  protected readonly note = signal('');
  protected readonly saveState = signal<'idle' | 'saving' | 'held' | 'added'>('idle');
  private url = '';
  private requests = new Subscription();

  ngOnChanges(): void {
    // Stream also updates a message for reads and reactions. Only an edited link starts a new round.
    if (this.url === this.link().url) return;
    this.url = this.link().url;
    this.requests.unsubscribe();
    this.requests = new Subscription();
    this.question.set(this.preview());
    this.picked.set('');
    this.answer.set('');
    this.note.set('');
    this.saveState.set('idle');
    if (this.preview()) return;
    this.requests.add(this.shares.quiz(this.link()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: question => this.question.set(question),
      error: () => this.question.set(null),
    }));
  }

  protected choose(choice: string): void {
    const question = this.question();
    if (!question || this.preview() || this.picked()) return;
    this.picked.set(choice);
    this.note.set('');
    this.requests.add(this.shares.previewCard(this.link().id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ({word}) => {
        const answer = quizAnswer(question, word);
        if (answer) this.answer.set(answer);
        else this.question.set(null);
      },
      error: () => {
        this.picked.set('');
        this.note.set($localize`Could not check your answer. Try again.`);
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
