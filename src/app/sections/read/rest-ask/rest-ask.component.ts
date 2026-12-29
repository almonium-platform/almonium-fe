import {ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, EventEmitter, Input, OnInit, Output, inject} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {Observable, finalize} from 'rxjs';

import {AnalyticsService} from '../../../services/analytics/analytics.service';
import {getErrorMessage} from '../../../shared/http-error';
import {logger} from '../../../shared/logger';
import {BookSample} from '../book.model';
import {ReadService} from '../read.service';

/**
 * The end of a level that has only its first chapter so far, or one story of a collection. The reader has just finished it, so this is where we
 * say plainly that the rest is not written yet, that it is written for those who ask, and take the ask: a member in
 * one tap, a guest through a free account, after which the ask is made for them (`askNow`).
 */
@Component({
  selector: 'app-rest-ask',
  imports: [RouterLink],
  templateUrl: './rest-ask.component.html',
  styleUrl: './rest-ask.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RestAskComponent implements OnInit {
  @Input({required: true}) bookId = '';
  @Input({required: true}) sample!: BookSample;
  @Input() level: string | null = null;
  /** The original this level was made from, where the story goes on today. */
  @Input() originalSlug: string | null = null;
  @Input() signedIn = false;
  /** The reader asked as a guest and is back with an account. */
  @Input() askNow = false;
  /** A guest wants the rest: the reader page remembers the place and opens the sign-up. */
  @Output() readonly signUp = new EventEmitter<void>();
  @Output() readonly askedForThem = new EventEmitter<void>();

  protected asked = false;
  protected busy = false;
  protected error = '';

  private readonly readService = inject(ReadService);
  private readonly analytics = inject(AnalyticsService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    if (!this.signedIn) return;
    if (this.askNow) {
      this.ask();
      this.askedForThem.emit();
      return;
    }
    this.readService.restAsked(this.bookId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: asked => { this.asked = asked; this.cdr.markForCheck(); },
      // The button stands: asking twice is one request.
      error: () => logger.warn('Whether the rest was asked for is unknown.'),
    });
  }

  protected ask(): void {
    if (!this.signedIn) {
      this.signUp.emit();
      return;
    }
    this.change(this.readService.askForRest(this.bookId), () => this.analytics.track('book_rest_asked', {book_id: this.bookId}));
  }

  protected takeBack(): void {
    this.change(this.readService.takeBackRest(this.bookId));
  }

  private change(call: Observable<boolean>, done?: () => void): void {
    if (this.busy) return;
    this.busy = true;
    this.error = '';
    call.pipe(
      finalize(() => { this.busy = false; this.cdr.markForCheck(); }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: asked => { this.asked = asked; done?.(); },
      error: error => this.error = getErrorMessage(error, $localize`That did not go through. Try again in a moment.`),
    });
  }
}
