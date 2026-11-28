import {Component, Input, OnDestroy, OnInit, inject, ChangeDetectionStrategy} from '@angular/core';
import {NgTemplateOutlet} from '@angular/common';
import {RouterLink} from '@angular/router';
import {BehaviorSubject, Subject, forkJoin, of} from 'rxjs';
import {catchError, finalize, switchMap, takeUntil} from 'rxjs/operators';
import {LanguageCode} from '../../../models/language.enum';
import {logger} from '../../../shared/logger';
import {readersLabel} from '../wanted/wanted.model';
import {WantedService} from '../wanted/wanted.service';
import {AuthorBatch, BATCH_PREVIEW, CatalogHit, authorBatches, catalogMeta} from './catalog.model';
import {CatalogService} from './catalog.service';
import {FreeFromNoteComponent} from './free-from-note.component';
import {FreeFromNote, copyrightCountdown, countryName, inArrivalSeason, inUnlockSeason, nextPublicDomainYear} from './public-domain-day';

/** Works the Public Domain Day shelf asks for. */
export const COMING_FREE_LIMIT = 12;
/** The Wanted page groups the whole batch by author, so it asks for as much of it as the server gives. */
export const COMING_FREE_QUEUE_LIMIT = 50;
/** On the shelf the rail waits for this many works lined up for the reader's country. */
export const SHELF_MIN_ROWS = 3;

/**
 * Public Domain Day (W8): the best-known works that become free next 1 January where the reader is, counted down to
 * the day, each with "Tell me", a want with a date attached. On the shelf the rail shows from October to December,
 * once three works are lined up; through January it reads "New this year" and a work that arrived has a Read link.
 * The Wanted page shows it all year. Absent when the list is empty or the catalogue does not answer.
 */
@Component({
  selector: 'app-coming-free',
  // an empty section takes no room, so the page around it keeps its rhythm
  host: {'[style.display]': "shown ? null : 'none'"},
  imports: [FreeFromNoteComponent, RouterLink, NgTemplateOutlet],
  templateUrl: './coming-free.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './coming-free.component.less',
})
export class ComingFreeComponent implements OnInit, OnDestroy {
  private catalogService = inject(CatalogService);

  /** Counts readers in this language when given; the Wanted page spans every language and sends none. */
  @Input() set language(value: LanguageCode | null) {
    this.language$.next(value);
  }

  /** Rows shown before "Show N more"; null shows them all. */
  @Input() preview: number | null = null;

  /** On the shelf: only in season (October to January), and only with three works lined up. */
  @Input() seasonal = false;

  /** A member can tap "Tell me"; a guest is sent to sign in. */
  @Input() authenticated = false;
  /**
   * The Wanted page's form of the section (W3): no lede, the date and day count once in the divider, the rows
   * ordered by wanters and then title.
   */
  @Input() queue = false;
  /** "Yours" on the Wanted page: only the works this reader asked to be told about. */
  @Input() mineOnly = false;

  /** The clock; tests set it. */
  now: () => Date = () => new Date();

  protected readonly year = nextPublicDomainYear(new Date());
  protected hits: CatalogHit[] = [];
  protected expanded = false;
  /** Rows this reader wants in the shelf's language, by catalogue id. */
  protected readonly wanted = new Set<string>();
  protected busy: string | null = null;
  protected signInFor: string | null = null;

  private wantedService = inject(WantedService);
  private readonly language$ = new BehaviorSubject<LanguageCode | null>(null);
  private readonly destroy$ = new Subject<void>();

  /** Subscribed once the first inputs are in, so the shelf's language is not preceded by a request without one. */
  ngOnInit(): void {
    this.language$.pipe(
      switchMap(language => this.catalogService.comingFree(this.year, this.queue ? COMING_FREE_QUEUE_LIMIT : COMING_FREE_LIMIT, language).pipe(
        catchError(error => {
          logger.warn('The coming-free list did not load; the section stays away.', error);
          return of([] as CatalogHit[]);
        }),
      )),
      takeUntil(this.destroy$),
    ).subscribe(hits => {
      this.hits = hits;
      this.wanted.clear();
      hits.filter(hit => hit.wantedByMe).forEach(hit => this.wanted.add(hit.id));
    });
  }

  /** Whether the rail stands at all: out of season or thin on the shelf, it stays away. */
  protected get shown(): boolean {
    if (this.rows.length === 0) return false;
    if (!this.seasonal) return true;
    const today = this.now();
    return (inUnlockSeason(today) || inArrivalSeason(today)) && this.hits.length >= SHELF_MIN_ROWS;
  }

  /** Through January the works have arrived: the rail is this year's, not next year's. */
  protected get arrived(): boolean {
    return inArrivalSeason(this.now());
  }

  /** The reader's country as the server placed them, named in their language; null when it did not say. */
  protected get country(): string | null {
    const code = this.hits.find(hit => hit.readerCountry)?.readerCountry ?? null;
    return code ? countryName(code) : null;
  }

  /** "Tell me" asks for the work on the day; tapped again it takes the want back. */
  protected toggle(hit: CatalogHit): void {
    if (!this.authenticated) {
      this.signInFor = hit.id;
      return;
    }
    const language = this.language$.value;
    if (!language || this.busy) return;
    this.busy = hit.id;
    const had = this.wanted.has(hit.id);
    const call = had ? this.wantedService.withdraw(hit.id, language) : this.wantedService.want(hit.id, language);
    call.pipe(finalize(() => this.busy = null)).subscribe({
      next: () => had ? this.wanted.delete(hit.id) : this.wanted.add(hit.id),
      error: error => logger.warn('The want did not go through.', error),
    });
  }

  protected get canWant(): boolean {
    return this.language$.value !== null && !this.arrived;
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** The heading's chip: next 1 January, from the reader's calendar. */
  protected get countdown(): FreeFromNote | null {
    return copyrightCountdown(this.year, new Date());
  }

  /** Whole days to next 1 January, for the Wanted page's divider. */
  protected get daysLeft(): number | null {
    const note = this.countdown;
    return note?.kind === 'countdown' ? note.days : null;
  }

  protected rowCountdown(hit: CatalogHit): FreeFromNote | null {
    return copyrightCountdown(hit.readerFreeFrom ?? hit.freeFrom ?? this.year, new Date());
  }

  /** The rows of this form of the section, before "Show N more" cuts them. */
  private get rows(): CatalogHit[] {
    if (!this.queue) return this.hits;
    return this.hits
      .filter(hit => !this.mineOnly || this.wanted.has(hit.id))
      .sort((a, b) => (b.readers ?? 0) - (a.readers ?? 0) || a.title.localeCompare(b.title));
  }

  /** The batch by author, as the Wanted page draws it (W3). */
  protected get batches(): AuthorBatch[] {
    return authorBatches(this.rows);
  }

  protected get visibleBatches(): AuthorBatch[] {
    const batches = this.batches;
    return this.expanded || this.preview === null ? batches : batches.slice(0, this.preview);
  }

  protected get hiddenBatches(): number {
    return this.batches.length - this.visibleBatches.length;
  }

  /** Authors whose rows the reader opened: a large group onto all its titles, a pair onto its two. */
  protected readonly openBatches = new Set<string>();
  protected readonly batchPreview = BATCH_PREVIEW;

  protected shownWorks(batch: AuthorBatch): CatalogHit[] {
    return this.openBatches.has(batch.key) ? batch.works : batch.works.slice(0, BATCH_PREVIEW);
  }

  protected titles(batch: AuthorBatch): string {
    return batch.works.map(work => work.title).join(', ');
  }

  protected allWanted(batch: AuthorBatch): boolean {
    return batch.works.every(work => this.wanted.has(work.id));
  }

  /** "Tell me about all 8": a dated want on each work not asked about yet; tapped when all are on, it takes them back. */
  protected toggleAll(batch: AuthorBatch): void {
    if (!this.authenticated) {
      this.signInFor = batch.key;
      return;
    }
    const language = this.language$.value;
    if (!language || this.busy) return;
    const withdraw = this.allWanted(batch);
    const works = withdraw ? batch.works : batch.works.filter(work => !this.wanted.has(work.id));
    this.busy = batch.key;
    forkJoin(works.map(work => (withdraw ? this.wantedService.withdraw(work.id, language) : this.wantedService.want(work.id, language)).pipe(
      // one work the server refuses must not undo the others
      catchError(error => {
        logger.warn('A want in the batch did not go through.', error);
        return of(null);
      }),
      switchMap(answer => of({work, done: answer !== null || withdraw})),
    ))).pipe(finalize(() => this.busy = null)).subscribe(results => {
      for (const {work, done} of results) {
        if (!done) continue;
        if (withdraw) this.wanted.delete(work.id);
        else this.wanted.add(work.id);
      }
    });
  }

  protected get visibleHits(): CatalogHit[] {
    const rows = this.rows;
    return this.expanded || this.preview === null ? rows : rows.slice(0, this.preview);
  }

  protected get hiddenCount(): number {
    return this.rows.length - this.visibleHits.length;
  }

  protected workLink(hit: CatalogHit): string[] {
    return hit.state === 'ON_SHELF' && hit.workSlug ? ['/books', hit.workSlug] : ['/works', hit.id];
  }

  protected meta(hit: CatalogHit): string {
    return catalogMeta(hit);
  }

  protected readersLabel(hit: CatalogHit): string | null {
    return readersLabel(hit.readers);
  }
}
