import {EmblemComponent} from '../../../shared/emblem/emblem.component';
import {LoadingIndicatorComponent} from '../../../shared/loading-indicator/loading-indicator.component';
import {Location, NgTemplateOutlet} from '@angular/common';
import {ChangeDetectionStrategy, Component, OnDestroy, OnInit, ViewChild, inject} from '@angular/core';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {Subject, Subscription, combineLatest, of} from 'rxjs';
import {catchError, finalize, switchMap, take, takeUntil} from 'rxjs/operators';
import {LanguageCode} from '../../../models/language.enum';
import {TargetLanguageDropdownService} from '../../../services/target-language-dropdown.service';
import {UserInfoService} from '../../../services/user-info.service';
import {getErrorMessage, httpStatus} from '../../../shared/http-error';
import {PopupTemplateStateService} from '../../../shared/modals/popup-template/popup-template-state.service';
import {PaywallComponent} from '../../../shared/paywall/paywall.component';
import {PageSeoService} from '../../../shared/seo/page-seo.service';
import {languageName} from '../../discover/entry-shape';
import {BookCoverComponent} from '../book-cover/book-cover.component';
import {StageState, ordinal, readersLabel, stageStates} from '../wanted/wanted.model';
import {WantedService} from '../wanted/wanted.service';
import {CatalogHit, ShelfBook, SourceOption, WorkPage, sourceLibraryName} from './catalog.model';
import {CatalogService} from './catalog.service';
import {BookChapter} from '../book-chapter.model';
import {groupBookChapters, groupTitle} from '../chapter-outline';
import {ReadService} from '../read.service';
import {LiveBook, LiveRefusal, LiveRow, liveRefusal, liveRows} from './live-book.model';
import {LiveBookService} from './live-book.service';
import {countryName, readerFreeNote} from './public-domain-day';
import {UnlockCountdownComponent} from './unlock-countdown.component';
import {UnlockMapComponent} from './unlock-map.component';

/** Which page this is: the refusal (W15), the want (W16, and W19 when the text can be fetched), or the date (W17). */
type WorkKind = 'copyright' | 'wantable' | 'dated';

/** After this long the wait says it is taking longer than usual (W20); it never gives up on its own. */
export const SLOW_AFTER_MS = 45_000;

/**
 * The page of a work that is not on the shelf. Every catalogue row opens one, so the three kinds of row behave
 * alike and a shared link lands somewhere: under copyright (W15), wantable (W16), free on a known date (W17). All
 * three wear the book page's header and put one status block where Start reading would be, then what the shelf
 * has by the same author. The page shows catalogue facts only: no cover art, no description and no level, because
 * we hold none of them. A work that is on the shelf goes straight to its book page.
 *
 * For a signed-in reader and a work whose original can be fetched at once, the block offers "Read the original"
 * (W19): the wait sits inside the page, four rows that fill in as the server reports them, and at the end the
 * block becomes Start reading.
 */
@Component({
  selector: 'app-catalog-work',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [EmblemComponent, LoadingIndicatorComponent, RouterLink, NgTemplateOutlet, PaywallComponent, BookCoverComponent, UnlockCountdownComponent, UnlockMapComponent],
  templateUrl: './catalog-work.component.html',
  styleUrl: './catalog-work.component.less',
})
export class CatalogWorkComponent implements OnInit, OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly catalog = inject(CatalogService);
  private readonly wantedService = inject(WantedService);
  private readonly liveBooks = inject(LiveBookService);
  private readonly readService = inject(ReadService);
  private readonly userInfo = inject(UserInfoService);
  private readonly languages = inject(TargetLanguageDropdownService);
  private readonly popups = inject(PopupTemplateStateService);
  private readonly seo = inject(PageSeoService);
  private readonly destroy$ = new Subject<void>();

  @ViewChild(PaywallComponent) private paywall?: PaywallComponent;

  protected page: WorkPage | null = null;
  protected missing = false;
  protected authenticated = false;
  private premium = false;
  /** The language the reader would read it in: what a want is for. Null for a guest. */
  private language: LanguageCode | null = null;

  protected wanted = false;
  protected readers: number | null = null;
  protected rank: number | null = null;
  protected busy = false;
  /** A guest tapped a button that needs an account. */
  protected signIn = false;
  /** The server's reason a want was refused, under the button. */
  protected wantRefusal: string | null = null;
  protected sources: SourceOption[] = [];
  protected editionsOpen = false;
  protected mapOpen = false;

  /** The book arriving live, once "Read the original" was tapped or a standing wait was found (W19). */
  protected live: LiveBook | null = null;
  /** The arrived book's chapters, once it is on the shelf (W19). */
  protected chapters: BookChapter[] = [];
  protected readonly groupChapters = groupBookChapters;
  protected readonly groupTitle = groupTitle;
  /** "Read the original" refused before any wait (W23). */
  protected refusal: LiveRefusal | null = null;
  protected opening = false;
  protected slow = false;
  private watching: Subscription | null = null;
  private slowTimer: ReturnType<typeof setTimeout> | null = null;

  protected readonly stageLabels = [
    $localize`:A stage of preparing a book:Text`,
    $localize`:A stage of preparing a book:Chapters`,
    $localize`:A stage of preparing a book:Level & words`,
    $localize`:A stage of preparing a book:On the shelf`,
  ];

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    combineLatest([this.userInfo.loadUserInfo().pipe(take(1)), this.languages.currentLanguage$.pipe(take(1))]).pipe(
      switchMap(([user, language]) => {
        this.authenticated = user !== null;
        this.premium = user?.premium ?? false;
        this.language = user ? language : null;
        return this.catalog.page(id, this.language);
      }),
      takeUntil(this.destroy$),
    ).subscribe({
      next: page => this.show(page),
      error: () => this.missing = true,
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    this.stopWatching();
    this.seo.clear();
  }

  protected get work(): CatalogHit | null {
    return this.page?.work ?? null;
  }

  protected get kind(): WorkKind {
    const work = this.work;
    if (work?.state === 'WANTABLE') return 'wantable';
    return work && readerFreeNote(work.readerFreeFrom, new Date())?.kind === 'live' ? 'dated' : 'copyright';
  }

  /** "Stephenie Meyer · 2005 · English": who, when, and the language it was written in. */
  protected get meta(): string {
    const work = this.work;
    if (!work) return '';
    const language = work.originalLanguage ? languageName(work.originalLanguage, $localize.locale ?? 'en') : null;
    return [work.author, work.year === null ? null : String(work.year), language].filter(Boolean).join(' · ');
  }

  /** "First of 4 in the Twilight series", when the catalogue knows the series. */
  protected get seriesLine(): string | null {
    const series = this.work?.series;
    if (!series) return null;
    const place = Number(series.position);
    return Number.isInteger(place) && place > 0
      ? $localize`Book ${place}:place: of ${series.size}:size: in the ${series.title}:series: series`
      : $localize`One of ${series.size}:size: in the ${series.title}:series: series`;
  }

  protected get chip(): string {
    const work = this.work;
    if (!work) return '';
    if (work.state === 'NOT_IN_YOUR_COUNTRY') return $localize`Not available in your country`;
    if (this.kind === 'wantable') return $localize`Not on the shelf yet`;
    return work.readerCountry && this.kind === 'dated'
      ? $localize`Under copyright in ${countryName(work.readerCountry)}:country:`
      : $localize`Under copyright`;
  }

  /** Three fixed claims: it is under copyright, only a licence would change that, we do not expect one. */
  protected get refusalCopy(): string {
    const work = this.work;
    if (!work) return '';
    if (work.state === 'NOT_IN_YOUR_COUNTRY') {
      return $localize`${work.title}:title: is on the shelf, but copyright still protects it in your country, so it can’t be opened there.`;
    }
    const until = work.readerFreeFrom ?? work.freeFrom;
    const term = until !== null && until > new Date().getFullYear()
      ? $localize`${work.title}:title: is under copyright until 1 January ${until}:year:.`
      : $localize`${work.title}:title: is under copyright and will be for decades.`;
    return $localize`${term}:term: We could only publish it with a licence from its publisher, and we don’t expect to get one.`;
  }

  /** Why the book can be wanted: free already, or not known to be, said as it is. */
  protected get wantCopy(): string {
    return this.page?.yearUnknown
      ? $localize`We can’t say yet whether this book is free: its year of publication is not known. Want it and we’ll check before anything is prepared.`
      : $localize`It is in the public domain. We prepare books in the order readers want them, so each want moves it up the queue.`;
  }

  /** "Read the original" is offered to a signed-in reader for a work whose text we can fetch (W19). */
  protected get canOpenNow(): boolean {
    return this.authenticated && this.kind === 'wantable' && !!this.page?.openable && !this.page.beingPrepared;
  }

  protected get readersLine(): string | null {
    return readersLabel(this.readers);
  }

  /** The work's place in the queue: order and state only, never a date. */
  protected get placeLine(): string | null {
    if (this.rank === null) return null;
    return this.wanted
      ? $localize`${ordinal(this.rank)}:place: in the queue. We’ll tell you when it’s on the shelf.`
      : $localize`${ordinal(this.rank)}:place: in the queue.`;
  }

  protected get stages(): {label: string; state: StageState}[] | null {
    const done = this.page?.stagesDone;
    return done === null || done === undefined ? null : stageStates(done).map((state, index) => ({label: this.stageLabels[index], state}));
  }

  protected get defaultSource(): SourceOption | null {
    return this.sources.find(option => option.preferred) ?? null;
  }

  protected get otherSources(): SourceOption[] {
    return this.sources.filter(option => !option.preferred && option.status === 'FREE');
  }

  protected libraryName(kind: string | null): string {
    return kind ? sourceLibraryName(kind) : '';
  }

  /** The wait's four rows; the first names the library the text is coming from now. */
  protected get liveRows(): LiveRow[] {
    return this.live ? liveRows(this.live, this.live.sourceKind ? sourceLibraryName(this.live.sourceKind) : null) : [];
  }

  protected levelLine(book: ShelfBook): string {
    return [book.author, book.levelProvisional || !book.cefrLevel ? $localize`Not rated` : book.cefrLevel].join(' · ');
  }

  /** "I want this", and "✓ Wanted" tapped again takes it back. The same want as the search row's. */
  protected toggleWant(sourceDownloadUrl: string | null = null): void {
    const work = this.work;
    if (!work || this.busy) return;
    if (!this.authenticated || !this.language) {
      this.signIn = true;
      return;
    }
    const language = this.language;
    this.busy = true;
    this.wantRefusal = null;
    if (this.wanted && !sourceDownloadUrl) {
      this.wantedService.withdraw(work.id, language).pipe(finalize(() => this.busy = false)).subscribe({
        next: () => {
          this.wanted = false;
          this.readers = this.readers !== null && this.readers - 1 >= 3 ? this.readers - 1 : null;
          this.refreshPlace();
        },
        error: error => this.wantRefusal = getErrorMessage(error, $localize`Couldn’t take it off Wanted`),
      });
      return;
    }
    this.wantedService.want(work.id, language, sourceDownloadUrl).pipe(finalize(() => this.busy = false)).subscribe({
      next: receipt => {
        this.wanted = true;
        this.readers = receipt.readers;
        this.rank = receipt.rank > 0 ? receipt.rank : this.rank;
        this.editionsOpen = false;
      },
      error: error => this.wantRefusal = httpStatus(error) === 409
        ? getErrorMessage(error, $localize`We can’t take a want for this one.`)
        : getErrorMessage(error, $localize`Couldn’t add it to Wanted`),
    });
  }

  /** "Read the original": starts the fetch or joins one, and the wait fills in where the button was. */
  protected readNow(): void {
    const work = this.work;
    if (!work || this.opening) return;
    this.opening = true;
    this.refusal = null;
    this.liveBooks.open(work.id).pipe(finalize(() => this.opening = false), takeUntil(this.destroy$)).subscribe({
      next: book => this.follow(book),
      error: error => {
        this.refusal = liveRefusal(error) ?? {sentence: getErrorMessage(error, $localize`The book could not be fetched.`), offer: 'retry'};
      },
    });
  }

  /** The way to read it anyway: a guest signs up, a free reader meets Premium, a member goes to the import page. */
  protected importCopy(): void {
    if (!this.authenticated) {
      void this.router.navigate(['/auth'], {fragment: 'sign-up'});
      return;
    }
    if (!this.premium) {
      if (this.paywall) this.popups.open(this.paywall.content, 'paywall');
      return;
    }
    void this.router.navigate(['/my-books/import']);
  }

  private show(page: WorkPage): void {
    if (page.editionSlug) {
      // On the shelf and readable here: the book page is the page.
      void this.router.navigate(['/books', page.editionSlug], {replaceUrl: true});
      return;
    }
    this.page = page;
    const work = page.work;
    this.wanted = work.wantedByMe;
    this.readers = work.readers;
    this.rank = page.rank;
    if (work.state === 'WANTABLE') {
      this.catalog.sources(work.id).pipe(catchError(() => of([] as SourceOption[])), takeUntil(this.destroy$))
        .subscribe(sources => this.sources = sources);
      const standing = this.authenticated ? this.liveBooks.standing(work.id) : null;
      if (standing) this.watch(standing);
    }
    const byline = work.author ? $localize`${work.title}:title: by ${work.author}:author:` : work.title;
    this.seo.describe({
      title: $localize`${byline}:book: | Almonium`,
      description: this.kind === 'wantable'
        ? $localize`${work.title}:title: is not on the Almonium shelf yet. Want it, and it moves up the queue of books being prepared.`
        : $localize`${work.title}:title: is under copyright, so Almonium can’t offer it. If you own a copy, you can import it and read it privately.`,
      path: `/works/${work.id}`,
    });
  }

  /** What the tap or a poll answered: keep asking while it arrives, and settle the page when it ends. */
  private follow(book: LiveBook): void {
    this.live = book;
    if (book.state === 'ARRIVING' && book.preparationId) {
      this.watch(book.preparationId);
    } else {
      this.settle(book);
    }
  }

  private watch(preparationId: string): void {
    this.stopWatching();
    this.slow = false;
    this.slowTimer = setTimeout(() => this.slow = true, SLOW_AFTER_MS);
    this.watching = this.liveBooks.watch(preparationId).subscribe({
      next: book => {
        this.live = book;
        if (book.state !== 'ARRIVING') this.settle(book);
      },
      // a poll that fails leaves the last step on the page; the reader can leave, the book arrives either way
      error: () => this.stopWatching(),
    });
  }

  private settle(book: LiveBook): void {
    this.stopWatching();
    if (book.state === 'READY' && book.editionSlug) {
      // Nothing opens by itself: the block becomes Start reading, and the address becomes the book's own.
      this.location.replaceState(`/books/${book.editionSlug}`);
      this.readService.getChapters({slug: book.editionSlug}).pipe(catchError(() => of([] as BookChapter[])), takeUntil(this.destroy$))
        .subscribe(chapters => this.chapters = [...chapters].sort((a, b) => a.sequence - b.sequence));
    }
  }

  private stopWatching(): void {
    this.watching?.unsubscribe();
    this.watching = null;
    if (this.slowTimer !== null) clearTimeout(this.slowTimer);
    this.slowTimer = null;
    this.slow = false;
  }

  /** After a withdrawal the place is the server's to say again. */
  private refreshPlace(): void {
    const work = this.work;
    if (!work) return;
    this.catalog.page(work.id, this.language).pipe(takeUntil(this.destroy$)).subscribe({
      next: page => this.rank = page.rank,
      error: () => undefined,
    });
  }
}
