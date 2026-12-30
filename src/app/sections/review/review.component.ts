import {EmblemComponent} from '../../shared/emblem/emblem.component';
import {LoadingIndicatorComponent} from '../../shared/loading-indicator/loading-indicator.component';
import {WordHistoryComponent} from '../../shared/word-history/word-history.component';
import {Component, OnDestroy, OnInit, inject, ChangeDetectionStrategy} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {RouterLink} from '@angular/router';
import {Subject, takeUntil} from 'rxjs';
import {LanguageCode} from '../../models/language.enum';
import {LanguageNameService} from '../../services/language-name.service';
import {LearningActivityService} from '../../services/learning-activity.service';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {getErrorMessage} from '../../shared/http-error';
import {LearningIntent, ReviewAnswer, ReviewItem, ReviewSession, ReviewSessionResult, ReviewSummary} from './review.model';
import {numberWord} from '../../shared/rhythm/rhythm.model';
import {BookWordsComponent} from './book-words.component';
import {ReviewService} from './review.service';
import {AnalyticsService} from '../../services/analytics/analytics.service';

type ReviewStage = 'overview' | 'session' | 'complete';

@Component({
  selector: 'app-review',
  templateUrl: './review.component.html',
  styleUrls: ['./review.component.less'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [BookWordsComponent, EmblemComponent, LoadingIndicatorComponent, WordHistoryComponent, FormsModule, RouterLink],
})
export class ReviewComponent implements OnInit, OnDestroy {
  private readonly reviewService = inject(ReviewService);
  private readonly languageService = inject(TargetLanguageDropdownService);
  private readonly languageNameService = inject(LanguageNameService);
  private readonly learningActivity = inject(LearningActivityService);
  private readonly analytics = inject(AnalyticsService);
  private readonly destroy$ = new Subject<void>();

  protected selectedLanguage = LanguageCode.EN;
  protected displayLanguageName = '';
  protected summary: ReviewSummary | null = null;
  protected session: ReviewSession | null = null;
  protected result: ReviewSessionResult | null = null;
  protected stage: ReviewStage = 'overview';
  protected currentIndex = 0;
  protected answerText = '';
  protected feedback: ReviewAnswer | null = null;
  protected openedHints = new Set<string>();
  protected loading = true;
  protected submitting = false;
  protected loadError = '';
  protected mistypeRecorded = false;

  ngOnInit(): void {
    this.languageService.currentLanguage$.pipe(takeUntil(this.destroy$)).subscribe(language => {
      this.selectedLanguage = language;
      this.displayLanguageName = this.languageNameService.getLanguageName(language);
      this.resetAndLoad();
    });
  }

  ngOnDestroy(): void {
    this.learningActivity.stop();
    this.destroy$.next();
    this.destroy$.complete();
  }

  protected get currentItem(): ReviewItem | null {
    return this.session?.items[this.currentIndex] ?? null;
  }

  protected startSession(bookId?: string): void {
    if (this.submitting || (!bookId && !this.summary?.sessionSize)) return;
    this.submitting = true;
    this.loadError = '';
    this.reviewService.startSession(this.selectedLanguage, bookId).pipe(takeUntil(this.destroy$)).subscribe({
      next: session => {
        this.session = session;
        this.currentIndex = 0;
        this.stage = session.items.length ? 'session' : 'overview';
        this.submitting = false;
        if (session.items.length) this.learningActivity.start('REVIEW', this.selectedLanguage);
        else this.loadSummary();
      },
      error: error => {
        this.submitting = false;
        this.loadError = getErrorMessage(error, $localize`Could not start your review session. Please try again.`);
      },
    });
  }

  protected toggleHint(type: string): void {
    if (this.feedback) return;
    if (this.openedHints.has(type)) {
      this.openedHints.delete(type);
    } else {
      this.openedHints.add(type);
    }
    this.openedHints = new Set(this.openedHints);
  }

  protected submitAnswer(revealed = false): void {
    const item = this.currentItem;
    if (!item || !this.session || this.feedback || this.submitting || (!revealed && !this.answerText.trim())) return;
    this.submitting = true;
    this.loadError = '';
    this.reviewService.answer(
      this.session.sessionId,
      item.itemId,
      item.promptId,
      this.answerText.trim(),
      [...this.openedHints],
      revealed,
    ).pipe(takeUntil(this.destroy$)).subscribe({
      next: feedback => {
        this.feedback = feedback;
        this.submitting = false;
      },
      error: error => {
        this.submitting = false;
        this.loadError = getErrorMessage(error, $localize`Your answer could not be recorded. Please try again.`);
      },
    });
  }

  protected nextItem(): void {
    if (!this.session || !this.feedback) return;
    if (this.currentIndex < this.session.items.length - 1) {
      this.currentIndex++;
      this.answerText = '';
      this.feedback = null;
      this.openedHints.clear();
      this.mistypeRecorded = false;
      this.loadError = '';
      return;
    }
    this.finishSession();
  }

  protected markMistype(): void {
    if (!this.feedback?.confusedWith || this.mistypeRecorded || this.submitting) return;
    this.submitting = true;
    this.reviewService.markMistype(this.feedback.eventId).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.mistypeRecorded = true;
        this.submitting = false;
      },
      error: error => {
        this.submitting = false;
        this.loadError = getErrorMessage(error, $localize`Could not record the mistype correction.`);
      },
    });
  }

  protected leaveSession(): void {
    this.stage = 'overview';
    this.session = null;
    this.feedback = null;
    this.answerText = '';
    this.openedHints.clear();
    this.loadSummary();
  }

  protected done(): void {
    this.resetAndLoad();
  }

  protected reencounter(itemId: string): void {
    if (this.submitting) return;
    this.submitting = true;
    this.reviewService.reencounter(itemId).pipe(takeUntil(this.destroy$)).subscribe({
      next: () => {
        this.submitting = false;
        this.loadSummary();
      },
      error: error => {
        this.submitting = false;
        this.loadError = getErrorMessage(error, $localize`Could not prepare a new prompt for this word.`);
      },
    });
  }

  /** "Fourteen words are due" is a sentence about a person's day, so small counts are said in a word. */
  protected dueHeading(due: number): string {
    return due === 1 ? $localize`One word is due` : $localize`${numberWord(due)}:count: words are due`;
  }

  protected sessionSizeWord(size: number): string {
    return numberWord(size);
  }

  protected leechHeading(count: number): string {
    return count === 1 ? $localize`One word has stopped moving` : $localize`${numberWord(count)}:count: words have stopped moving`;
  }

  protected totalHeading(total: number): string {
    return total === 1 ? $localize`One word` : $localize`${numberWord(total)}:count: words`;
  }

  protected intentLabel(intent: LearningIntent): string {
    return ({
      UNDERSTAND: $localize`Understand`,
      PRODUCE: $localize`Produce`,
      PRONOUNCE: $localize`Pronounce`,
      DISAMBIGUATE: $localize`Tell apart`,
      CHUNK: $localize`Use the chunk`,
    })[intent];
  }

  protected answerPlaceholder(intent: LearningIntent): string {
    return intent === 'PRODUCE' ? $localize`Word, with the article` : $localize`Meaning in your own words`;
  }

  protected get isLastItem(): boolean {
    return this.session !== null && this.currentIndex === this.session.items.length - 1;
  }

  protected intentInstruction(intent: LearningIntent): string {
    return intent === 'UNDERSTAND'
      ? $localize`Write what this means.`
      : intent === 'DISAMBIGUATE'
        ? $localize`Write the exact word that fits this meaning.`
        : $localize`Write it in the language you are learning.`;
  }

  protected savedAgo(savedAt: Date): string {
    const days = Math.max(0, Math.floor((Date.now() - savedAt.getTime()) / 86_400_000));
    if (days === 0) return $localize`Saved today`;
    return days === 1 ? $localize`Saved 1 day ago` : $localize`Saved ${days}:days: days ago`;
  }

  private resetAndLoad(): void {
    this.stage = 'overview';
    this.session = null;
    this.result = null;
    this.feedback = null;
    this.currentIndex = 0;
    this.answerText = '';
    this.openedHints.clear();
    this.loadSummary();
  }

  private loadSummary(): void {
    this.loading = true;
    this.loadError = '';
    this.reviewService.getSummary(this.selectedLanguage).pipe(takeUntil(this.destroy$)).subscribe({
      next: summary => {
        this.summary = summary;
        this.loading = false;
      },
      error: error => {
        this.summary = null;
        this.loading = false;
        this.loadError = getErrorMessage(error, $localize`Could not load your review queue. Please try again.`);
      },
    });
  }

  private finishSession(): void {
    if (!this.session) return;
    this.submitting = true;
    this.reviewService.getResult(this.session.sessionId).pipe(takeUntil(this.destroy$)).subscribe({
      next: result => {
        this.result = result;
        this.stage = 'complete';
        this.submitting = false;
        this.learningActivity.stop(true);
        this.analytics.track('review_session_completed', {
          total: result.total,
          straight_through: result.straightThrough,
          after_hint: result.afterHint,
          confused: result.confused,
        });
      },
      error: error => {
        this.submitting = false;
        this.loadError = getErrorMessage(error, $localize`Could not load the session record. Please try again.`);
      },
    });
  }
}
