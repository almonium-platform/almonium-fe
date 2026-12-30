import {LoadingIndicatorComponent} from '../../../shared/loading-indicator/loading-indicator.component';
import {Component, OnDestroy, OnInit, inject, ChangeDetectionStrategy} from '@angular/core';
import {RouterLink} from '@angular/router';
import {TuiNotificationService} from '@taiga-ui/core/components';
import {EMPTY, Subject} from 'rxjs';
import {catchError, finalize, switchMap, takeUntil} from 'rxjs/operators';
import {LanguageCode} from '../../../models/language.enum';
import {TargetLanguageDropdownService} from '../../../services/target-language-dropdown.service';
import {LanguageNameService} from '../../../services/language-name.service';
import {getErrorMessage, httpStatus} from '../../../shared/http-error';
import {BookCoverComponent} from '../book-cover/book-cover.component';
import {ComingFreeComponent} from '../catalog/coming-free.component';
import {ArrivedRow, StageState, WantedQueue, WantedRow, readersLabel, stageStates} from './wanted.model';
import {WantedService} from './wanted.service';

export type WantedView = 'everyone' | 'mine';

/**
 * The Wanted page (W3): what is being prepared, the public queue ranked by readers, and what arrived lately. It
 * says order and state only, never a date: the rank is a strong hint to editorial, not a promise.
 */
@Component({
  selector: 'app-wanted',
  imports: [LoadingIndicatorComponent, RouterLink, ComingFreeComponent, BookCoverComponent],
  templateUrl: './wanted.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './wanted.component.less',
})
export class WantedComponent implements OnInit, OnDestroy {
  private wantedService = inject(WantedService);
  private languageNameService = inject(LanguageNameService);
  private alertService = inject(TuiNotificationService);
  private languages = inject(TargetLanguageDropdownService);

  /** The reading language: what "Tell me" on a dated row is a want for. */
  protected language: LanguageCode | null = null;
  /** How many rows "Free on a date" and "Recently arrived" show before "Show more". */
  protected readonly arrivedPreview = 5;
  protected arrivedExpanded = false;

  /** The four stages of a work being prepared from a free text, in order. */
  protected readonly stageLabels = [
    $localize`:A stage of preparing a book:Text`,
    $localize`:A stage of preparing a book:Chapters`,
    $localize`:A stage of preparing a book:Level & words`,
    $localize`:A stage of preparing a book:On the shelf`,
  ];

  protected view: WantedView = 'everyone';
  protected wanted: WantedQueue | null = null;
  protected loading = false;
  protected loadError = false;
  /** The row whose want is on its way to the server. */
  protected busy: string | null = null;
  /** The server's reason a want was refused (409), under its row. */
  protected refusal: {key: string; message: string} | null = null;

  private readonly load$ = new Subject<void>();
  private readonly destroy$ = new Subject<void>();

  ngOnInit(): void {
    this.load$.pipe(
      switchMap(() => {
        this.loading = true;
        this.loadError = false;
        return this.wantedService.queue(this.view === 'mine').pipe(
          catchError(() => {
            this.loadError = true;
            return EMPTY;
          }),
          finalize(() => this.loading = false),
        );
      }),
      takeUntil(this.destroy$),
    ).subscribe(wanted => this.wanted = wanted);
    this.languages.currentLanguage$.pipe(takeUntil(this.destroy$)).subscribe(language => this.language = language);
    this.reload();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  protected reload(): void {
    this.load$.next();
  }

  protected setView(view: WantedView): void {
    if (this.view === view) return;
    this.view = view;
    this.refusal = null;
    this.reload();
  }

  protected get mineCount(): number {
    return this.wanted?.mineCount ?? 0;
  }

  /** Recently arrived: newest first as the server sends them, five until "Show all". */
  protected get shownArrived(): ArrivedRow[] {
    const rows = this.wanted?.recentlyArrived ?? [];
    return this.arrivedExpanded ? rows : rows.slice(0, this.arrivedPreview);
  }

  protected key(row: Pick<WantedRow, 'catalogWorkId' | 'language'>): string {
    return `${row.catalogWorkId}:${row.language}`;
  }

  protected languageName(code: string): string {
    return this.languageNameService.getLanguageName(code);
  }

  /** "author · Language"; "author · Polish edition" when the shelf has the work in another language already. */
  protected rowMeta(row: WantedRow): string {
    const language = this.languageName(row.language);
    const where = row.workSlug ? $localize`${language}:language: edition` : language;
    return [row.author, where].filter(Boolean).join(' · ');
  }

  protected arrivedMeta(row: ArrivedRow): string {
    return [row.author, this.languageName(row.language), row.cefrLevel].filter(Boolean).join(' · ');
  }

  protected readersLabel(row: WantedRow): string | null {
    return readersLabel(row.readers);
  }

  /** The card's four bars, or none when the work is not being prepared from a free text. */
  protected stages(row: WantedRow): {label: string; state: StageState}[] | null {
    if (row.stagesDone === null) return null;
    return stageStates(row.stagesDone).map((state, index) => ({label: this.stageLabels[index], state}));
  }

  /** "I want this" and "✓ Wanted" as on the search rows; the queue reloads, since rank and readers move with it. */
  protected toggle(row: WantedRow): void {
    if (this.busy) return;
    const key = this.key(row);
    this.busy = key;
    this.refusal = null;
    const call = row.wantedByMe
      ? this.wantedService.withdraw(row.catalogWorkId, row.language)
      : this.wantedService.want(row.catalogWorkId, row.language);
    call.pipe(finalize(() => this.busy = null)).subscribe({
      next: () => this.reload(),
      error: error => {
        if (httpStatus(error) === 409) {
          this.refusal = {key, message: getErrorMessage(error, $localize`We can’t take a want for this one.`)};
          return;
        }
        const fallback = row.wantedByMe ? $localize`Couldn’t take it off Wanted` : $localize`Couldn’t add it to Wanted`;
        this.alertService.open(getErrorMessage(error, fallback), {appearance: 'negative'}).subscribe();
      },
    });
  }
}
