import {logger} from "../../shared/logger";
import { Component, ElementRef, OnDestroy, OnInit, TemplateRef, ViewChild, inject, ChangeDetectionStrategy } from '@angular/core';
import {ReadService} from "./read.service";
import {editionKind} from './edition-kind';
import {Book, ratedLevel} from './book.model';
import {putForward} from './quiet-books';
import {Router, RouterLink} from "@angular/router";
import {TargetLanguageDropdownService} from "../../services/target-language-dropdown.service";
import {FormControl, ReactiveFormsModule} from "@angular/forms";
import {TuiDataListDropdownManager, TuiSkeleton} from "@taiga-ui/kit/directives";
import {BehaviorSubject, debounceTime, forkJoin, merge, of, Subject, take} from "rxjs";
import {catchError, distinctUntilChanged, filter, finalize, switchMap, takeUntil, tap} from "rxjs/operators";
import {CEFRLevel} from "../../models/userinfo.model";
import {UserInfoService} from "../../services/user-info.service";
import {SharedLucideIconsModule} from "../../shared/shared-lucide-icons.module";
import {TuiNotificationService, TuiOption} from "@taiga-ui/core/components";
import {TuiDropdownContext, TuiDropdownDirective, TuiHint} from "@taiga-ui/core/portals";
import {AsyncPipe, DatePipe, NgStyle} from "@angular/common";
import {BookCoverComponent} from './book-cover/book-cover.component';
import {BookImport, BookImportMetadataStatus, BookImportQuota, BookImportStatus, importCoverUrl} from './book-import.model';
import {PaywallComponent} from '../../shared/paywall/paywall.component';
import {PopupTemplateStateService} from '../../shared/modals/popup-template/popup-template-state.service';
import {LocalStorageService} from '../../services/local-storage.service';
import {TranslationOrder, TranslationOrderStatus, TranslationRequestQuota} from './translation-order.model';
import {LanguageNameService} from '../../services/language-name.service';
import {LanguageCode} from '../../models/language.enum';
import {BookHue, bookColor, bookInk, dominantBookHue, hashedBookHue, hashedSpineWidth} from './book-hue';
import {getErrorMessage} from '../../shared/http-error';
import {TilePreferences, WorkTile, byTitle, groupIntoWorks, originalsFirst, recommendedOrder, tileEditionsLabel} from './work-tile';
import {ReaderPositionStorage} from './reader/reader-position-storage.service';
import {CertificateMomentComponent} from './certificate/certificate-moment.component';
import {CatalogResultsComponent} from './catalog/catalog-results.component';
import {ComingFreeComponent} from './catalog/coming-free.component';

type ShelfViewMode = 'covers' | 'spines';
/** The library's two views (G23, G24). Spines stay on the reader's own shelf, where there are only a few. */
type LibraryView = 'covers' | 'list';
/** How many tiles the library draws before the reader scrolls to its foot, and how many each arrival adds. */
const LIBRARY_PAGE = 42;
/** The sort the library opens on: by the reader's level when there is one, by title when there is not. */
const DEFAULT_SORT = 'Recommended';

@Component({
  selector: 'app-read',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    SharedLucideIconsModule,
    TuiDataListDropdownManager,
    AsyncPipe,
    DatePipe,
    NgStyle,
    TuiSkeleton,
    TuiDropdownContext,
    TuiDropdownDirective,
    TuiHint,
    TuiOption,
    BookCoverComponent,
    PaywallComponent,
    CertificateMomentComponent,
    CatalogResultsComponent,
    ComingFreeComponent,
  ],
  templateUrl: './read.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './read.component.less'
})
export class ReadComponent implements OnInit, OnDestroy {
  private readService = inject(ReadService);
  private targetLanguageDropdownService = inject(TargetLanguageDropdownService);
  private userInfoService = inject(UserInfoService);
  private alertService = inject(TuiNotificationService);
  private router = inject(Router);
  private popupTemplateStateService = inject(PopupTemplateStateService);
  private localStorageService = inject(LocalStorageService);
  private languageNameService = inject(LanguageNameService);
  private positionStorage = inject(ReaderPositionStorage);

  @ViewChild(PaywallComponent) private paywallComponent?: PaywallComponent;
  @ViewChild('certificateSheet', {static: true}) private certificateSheet!: TemplateRef<unknown>;
  /** The finished book whose certificate the sheet shows (K4). */
  protected certificateBook: Book | null = null;

  /**
   * The foot of the shelf. Reaching it draws the next 42 tiles (G23); once none are left it shows the Wanted
   * line (G18), so a full shelf never advertises what it lacks before the reader has seen all of it.
   */
  @ViewChild('shelfEnd') set shelfEnd(element: ElementRef<HTMLElement> | undefined) {
    this.shelfEndObserver?.disconnect();
    this.shelfEndObserver = null;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') {
      this.shownCount = Number.MAX_SAFE_INTEGER;
      this.shelfEndReached = true;
      return;
    }
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      if (this.shownCount < this.shelfTiles.length) {
        this.shownCount += LIBRARY_PAGE;
        // Observing again reports afresh, in case the foot is still on screen after the new rows are drawn.
        observer.unobserve(element.nativeElement);
        observer.observe(element.nativeElement);
      } else {
        this.shelfEndReached = true;
      }
    });
    observer.observe(element.nativeElement);
    this.shelfEndObserver = observer;
  }

  private shelfEndObserver: IntersectionObserver | null = null;
  protected shelfEndReached = false;
  private shownCount = LIBRARY_PAGE;

  private readonly destroy$ = new Subject<void>();
  filteredBooks: Book[] = [];
  protected allBooks: Book[] = [];
  protected continueReading: Book[] = [];
  protected isAuthenticated = false;
  protected isPremium = false;
  protected privateBooks: BookImport[] = [];
  protected importQuota: BookImportQuota | null = null;
  protected readonly importStatus = BookImportStatus;
  protected readonly orderStatus = TranslationOrderStatus;
  protected orders: TranslationOrder[] = [];
  protected requestQuota: TranslationRequestQuota | null = null;
  protected withdrawing: string | null = null;
  protected currentLanguageName = '';
  protected currentLanguage: LanguageCode | null = null;
  /** Public Domain Day rows under the shelf before "Show N more": a glance, the Wanted page has the rest. */
  protected readonly comingFreePreview = 3;
  /** Hues sampled from cover art, by work (or import id); anything missing falls back to the hash. */
  private sampledHues = new Map<string, BookHue>();

  titleFormControl = new FormControl<string>('');
  sortParameters: string[] = [DEFAULT_SORT, 'Newest first', 'Oldest first', 'Shortest first', 'Longest first', 'Level: low to high', 'Level: high to low'];
  sortControl = new FormControl<string>(DEFAULT_SORT);

  cefrLevels: (CEFRLevel | 'Any level')[] = ['Any level', ...Object.values(CEFRLevel)];
  cefrLevelControl = new FormControl<CEFRLevel | 'Any level'>('Any level');
  /** The sort keys stay English in the control; only the option text is translated. */
  private readonly sortLabels: Record<string, string> = {
    'Newest first': $localize`Newest first`,
    'Oldest first': $localize`Oldest first`,
    'Shortest first': $localize`Shortest first`,
    'Longest first': $localize`Longest first`,
    'Level: low to high': $localize`Level: low to high`,
    'Level: high to low': $localize`Level: high to low`,
  };

  selectedBook: Book | null = null;
  parallelTranslationToggle = false;
  protected readonly editionOptions = [
    {value: 'all', label: $localize`All editions`},
    {value: 'original', label: $localize`Originals`},
    {value: 'adaptation', label: $localize`Adaptations`},
    {value: 'translation', label: $localize`Translations`},
    {value: 'machine_translation', label: $localize`AI translations`},
    {value: 'human_translation', label: $localize`Human translations`},
  ];
  protected readonly editionControl = new FormControl('all', {nonNullable: true});
  protected readonly languageControl = new FormControl<LanguageCode | ''>('', {nonNullable: true});
  protected shelfLanguages: LanguageCode[] = [];
  protected libraryView: LibraryView = this.localStorageService.getItem<string>('read_library_view') === 'list' ? 'list' : 'covers';
  protected privateView: ShelfViewMode = this.localStorageService.getItem<ShelfViewMode>('read_private_view') ?? 'spines';

  loadingSubject$ = new BehaviorSubject<boolean>(false);
  loading$ = this.loadingSubject$.asObservable();

  ngOnInit() {
    this.userInfoService.loadUserInfo().pipe(take(1)).subscribe(user => {
      this.isAuthenticated = user !== null;
      this.isPremium = user?.premium ?? false;
      this.refreshBooks();
      if (this.isAuthenticated) {
        this.loadPrivateLibrary();
        this.loadRequests();
      }
    });
    this.targetLanguageDropdownService.currentLanguage$.pipe(takeUntil(this.destroy$)).subscribe(language => {
      this.currentLanguage = language;
      this.currentLanguageName = this.languageNameService.getLanguageName(language);
    });
    this.searchFromLink();
    this.listenToBookSearch();
    this.listenToSortChanges();
    merge(this.cefrLevelControl.valueChanges, this.editionControl.valueChanges, this.languageControl.valueChanges)
      .pipe(takeUntil(this.destroy$)).subscribe(() => this.applyFiltersAndSort());
  }

  ngOnDestroy() {
    this.shelfEndObserver?.disconnect();
    this.destroy$.next();
    this.destroy$.complete();
  }

  // Re-run the filter/sort logic every time a toggle changes
  private applyFiltersAndSort() {
    let books = this.allBooks;

    const language = this.languageControl.value;
    if (language) books = books.filter(book => book.language === language);
    // a visitor who has asked for nothing is not shown a quiet language; a signed-in reader's shelf is
    // already the language they learn
    if (!this.isAuthenticated) books = putForward(books, Boolean(language || this.searchTerm));

    const type = this.editionControl.value;
    if (type !== 'all') {
      books = books.filter(book => type === 'translation'
        ? editionKind(book.editionType) === 'translation'
        : book.editionType === type);
    }
    const term = this.searchTerm;
    if (term) {
      books = books.filter(book => this.matchesSearch(book.title, book.author)
        || book.otherTitles?.some(title => title.toLowerCase().includes(term)));
    }

    if (this.cefrLevelControl.value !== 'Any level') {
      books = books.filter(book => {
        // with a level chosen an unrated book is left out, because we cannot say it fits (W21)
        if (!ratedLevel(book)) return false;
        const bookLevel = this.cefrLevelToNumber(book.cefrLevel);
        const selectedLevelNum = this.cefrLevelToNumber(this.cefrLevelControl.value ?? CEFRLevel.B1);

        return selectedLevelNum === bookLevel;
      });
    }

    if (this.parallelTranslationToggle) {
      books = books.filter(book => book.hasParallelTranslation);
    }

    books = [...books];
    this.sortBooks(books);

    // Apply the filtered books to the component
    this.filteredBooks = books;
    this.shownCount = LIBRARY_PAGE;
  }

  /** `/read?q=…` opens the library already searched: the landing's own search and its covers hand over this way. */
  private searchFromLink(): void {
    const query = this.router.parseUrl(this.router.url).queryParamMap.get('q')?.trim();
    if (query) this.titleFormControl.setValue(query);
  }

  private get searchTerm(): string {
    return (this.titleFormControl.value ?? '').trim().toLowerCase();
  }

  private matchesSearch(title: string, author: string | null): boolean {
    const term = this.searchTerm;
    return title.toLowerCase().includes(term) || (author ?? '').toLowerCase().includes(term);
  }

  private listenToSortChanges() {
    this.sortControl.valueChanges.pipe(
      distinctUntilChanged(),
      takeUntil(this.destroy$)
    ).subscribe(() => this.applyFiltersAndSort());
  }

  private listenToBookSearch(): void {
    this.titleFormControl.valueChanges
      .pipe(
        filter(value => value !== null),
        debounceTime(300),
        distinctUntilChanged(),
        takeUntil(this.destroy$)
      )
      .subscribe(() => this.applyFiltersAndSort());
  }

  private fetchBooksOnLanguageChange() {
    this.filteredBooks = [];
    this.targetLanguageDropdownService.currentLanguage$
      .pipe(
        tap(() => this.loadingSubject$.next(true)), // Set loading true when language changes *before* fetching
        switchMap(language => {
          return this.readService.getBooksForLang(language, true)
            .pipe(
              catchError(error => {
                logger.error("Error fetching books:", error);
                return of({
                  available: [],
                  favorites: [],
                  continueReading: [],
                });
              }),
              finalize(() => this.loadingSubject$.next(false))
            );
        }),
        takeUntil(this.destroy$)
      )
      .subscribe(view => {
        // This subscribe now only handles the *result* of the fetch operation
        this.allBooks = [...view.continueReading, ...view.available, ...view.favorites];
        this.filteredBooks = this.allBooks;
        this.continueReading = view.continueReading;
        this.applyFiltersAndSort();
        this.sampleCoverHues(this.allBooks);
      });
  }

  private fetchPublicBooks() {
    this.loadingSubject$.next(true);
    this.readService.getBooks().pipe(
      catchError(error => {
        logger.error('Error fetching public books:', error);
        return of([] as Book[]);
      }),
      finalize(() => this.loadingSubject$.next(false)),
      takeUntil(this.destroy$),
    ).subscribe(books => {
      this.allBooks = books;
      this.shelfLanguages = [...new Set(books.map(book => book.language))]
        .sort((a, b) => this.languageName(a).localeCompare(this.languageName(b)));
      this.continueReading = [];
      this.applyFiltersAndSort();
      this.sampleCoverHues(books);
    });
  }

  /**
   * Snap each cover's dominant colour to the palette so a spine matches the art it stands for. The hue is
   * kept per work, so a tile keeps its colour whichever edition it opens.
   */
  private sampleCoverHues(books: Book[]): void {
    for (const book of books) {
      if (!book.coverUrl || this.sampledHues.has(book.workSlug)) continue;
      void dominantBookHue(book.coverUrl).then(hue => {
        if (hue !== null) this.sampledHues.set(book.workSlug, hue);
      });
    }
  }

  private refreshBooks() {
    if (this.isAuthenticated) this.fetchBooksOnLanguageChange();
    else this.fetchPublicBooks();
  }

  protected startImport(): void {
    if (!this.isAuthenticated) {
      void this.router.navigate(['/auth'], {fragment: 'sign-up'});
      return;
    }
    if (!this.isPremium) {
      if (this.paywallComponent) {
        this.popupTemplateStateService.open(this.paywallComponent.content, 'paywall');
      }
      return;
    }
    void this.router.navigate(['/my-books/import']);
  }

  protected importActionLabel(): string {
    if (!this.isAuthenticated) return $localize`Sign up to import`;
    return this.isPremium ? $localize`Import a book` : $localize`Unlock private imports`;
  }

  /**
   * The Yours label's count: the books on the shelf, and from the eighth "8 of 10", because the private cap is
   * ten books at a time rather than a monthly allowance (G3). Nothing counts down in the header.
   */
  protected get yoursCountLabel(): string {
    const count = this.privateBooks.length;
    const limit = this.importQuota?.limit ?? 0;
    return limit > 0 && count >= limit - 2 ? $localize`${count}:count: of ${limit}:limit:` : `${count}`;
  }

  /** The line under the fulfilment notice: how much of the monthly allowance is still free. */
  protected requestsLeftLabel(): string | null {
    const quota = this.requestQuota;
    if (!quota || quota.limit < 0) return null;
    const remaining = Math.max(0, quota.limit - quota.used);
    return remaining === 1
      ? $localize`1 request left this month.`
      : $localize`${remaining}:remaining: requests left this month.`;
  }

  protected levelLabel(level: CEFRLevel | 'Any level'): string {
    return level === 'Any level' ? $localize`Any level` : level;
  }

  protected languageName(code: LanguageCode): string {
    return this.languageNameService.getLanguageName(code);
  }

  protected pagesLabel(wordCount: number): string {
    const pages = Math.max(1, Math.ceil(wordCount / 250));
    return $localize`${pages}:pages: pp`;
  }

  protected bookAriaLabel(book: {title: string; author: string | null}): string {
    return book.author ? $localize`${book.title}:title: by ${book.author}:author:` : book.title;
  }

  /** Whether anything besides the search narrows the shelf: only then is there something to clear. */
  protected get filtersSet(): boolean {
    return this.filterParts.length > 0;
  }

  /** Name the filters that narrowed the shelf. */
  protected get emptyFilterMessage(): string {
    return $localize`Nothing ${this.filterParts.join(' ')}:filters:.`;
  }

  private get filterParts(): string[] {
    const level = this.cefrLevelControl.value;
    const parts: string[] = [];
    if (level && level !== 'Any level') parts.push($localize`at ${level}:level:`);
    if (this.parallelTranslationToggle) parts.push($localize`with parallel text`);
    if (this.languageControl.value) parts.push($localize`in ${this.languageName(this.languageControl.value)}:language:`);
    if (this.editionControl.value !== 'all') {
      const option = this.editionOptions.find(item => item.value === this.editionControl.value);
      if (option) parts.push($localize`under “${option.label}:edition:”`);
    }
    return parts;
  }

  private loadPrivateLibrary(): void {
    forkJoin({
      imports: this.readService.getBookImports().pipe(catchError(() => of([] as BookImport[]))),
      quota: this.readService.getBookImportQuota().pipe(catchError(() => of(null))),
    }).pipe(takeUntil(this.destroy$)).subscribe(({imports, quota}) => {
      this.privateBooks = imports;
      this.importQuota = quota;
    });
  }

  private loadRequests(): void {
    forkJoin({
      orders: this.readService.getTranslationOrders().pipe(catchError(() => of([] as TranslationOrder[]))),
      quota: this.readService.getTranslationRequestQuota().pipe(catchError(() => of(null))),
    }).pipe(takeUntil(this.destroy$)).subscribe(({orders, quota}) => {
      this.orders = orders;
      this.requestQuota = quota;
    });
  }

  /** Fulfilled requests the reader has not opened yet: the notice at the top of the page. */
  protected get unseenReadyOrders(): TranslationOrder[] {
    return this.orders.filter(order => order.status === TranslationOrderStatus.READY && !order.seenAt);
  }

  /**
   * What is still owed to the reader (G8): asked rows, and ready rows until they are opened. A ready row leaves the
   * moment its Read is tapped or the pair is opened from the shelf; the book is on the shelf now, and that is where it
   * lives. The card is not a history.
   */
  protected get openOrders(): TranslationOrder[] {
    return this.orders.filter(order => order.status !== TranslationOrderStatus.READY || !order.seenAt);
  }

  protected openFulfilled(order: TranslationOrder): void {
    if (!order.seenAt) {
      this.readService.markTranslationOrderSeen(order.id).subscribe({
        next: () => this.orders = this.orders.map(o => o.id === order.id ? {...o, seenAt: new Date().toISOString()} : o),
        error: error => logger.warn('Could not mark the request as seen', error),
      });
    }
    void this.router.navigate(['/books', order.bookEditionSlug]);
  }

  protected withdraw(order: TranslationOrder): void {
    if (this.withdrawing) return;
    this.withdrawing = order.id;
    this.readService.cancelTranslationOrder(order.bookId, order.language)
      .pipe(finalize(() => this.withdrawing = null))
      .subscribe({
        next: () => {
          this.orders = this.orders.filter(o => o.id !== order.id);
          if (this.requestQuota) this.requestQuota = {...this.requestQuota, used: Math.max(0, this.requestQuota.used - 1)};
        },
        error: error => this.alertService.open(getErrorMessage(error, $localize`Couldn't withdraw the request`), {appearance: 'negative'}).subscribe(),
      });
  }

  /** The empty search names the term (G18); the catalogue rows under the shelf are what to do about it. */
  protected get emptySearchTerm(): string | null {
    const term = this.titleFormControl.value?.trim() ?? '';
    return term.length > 0 ? term : null;
  }

  private sortBooks(books: Book[]) {
    books.sort((a, b) => this.compareBooks(a, b));
  }

  /**
   * The default option is named for what it does: "Recommended" once there is a level to sort by, and
   * "Title: A to Z" for a guest or a language the reader has no level in.
   */
  protected sortLabel(sort: string): string {
    if (sort !== DEFAULT_SORT) return this.sortLabels[sort];
    return this.selfLevel ? $localize`Recommended` : $localize`Title: A to Z`;
  }

  /** The reader's self-reported level in the shelf's language; null for a guest. */
  private get selfLevel(): CEFRLevel | null {
    const learner = this.userInfoService.currentUserInfo?.learners.find(item => item.language === this.currentLanguage);
    return learner?.selfReportedLevel ?? null;
  }

  /** The chosen order; when its keys tie, originals come before translations (G17). */
  private compareBooks(a: Book, b: Book): number {
    const sortBy = this.sortControl.value;
    if (sortBy === DEFAULT_SORT) {
      const level = this.selfLevel;
      return level ? recommendedOrder(level, this.currentLanguage)(a, b) : byTitle(a, b) || originalsFirst(a, b);
    }
    let order = 0;
    if (sortBy === 'Newest first') order = b.publicationYear - a.publicationYear;
    if (sortBy === 'Oldest first') order = a.publicationYear - b.publicationYear;
    if (sortBy === 'Shortest first') order = a.wordCount - b.wordCount;
    if (sortBy === 'Longest first') order = b.wordCount - a.wordCount;
    // an unrated book comes after the rated ones in either direction
    if (sortBy === 'Level: low to high' || sortBy === 'Level: high to low') {
      const unrated = Number(!ratedLevel(a)) - Number(!ratedLevel(b));
      const byLevel = this.cefrLevelToNumber(a.cefrLevel) - this.cefrLevelToNumber(b.cefrLevel);
      order = unrated || (ratedLevel(a) ? (sortBy === 'Level: low to high' ? byLevel : -byLevel) : 0);
    }
    return order || originalsFirst(a, b);
  }

  private cefrLevelToNumber(level: string): number {
    const cefrMap: Record<string, number> = {A1: 1, A2: 2, B1: 3, B2: 4, C1: 5, C2: 6};
    return cefrMap[level] || 0;
  }

  onRightClick(event: MouseEvent, book: Book): void {
    event.preventDefault(); // Prevent the default context menu from showing
    this.selectedBook = book; // Set the selected book's ID
    logger.debug('Right-clicked on book with ID:', this.selectedBook.id);
  }

  undoProgress() {
    const bookId = this.selectedBook?.id;
    if (!bookId) return;
    this.targetLanguageDropdownService.currentLanguage$.pipe(take(1)).subscribe(() => {
      this.readService.deleteProgress(bookId)
        .subscribe({
          next: () => {
            this.fetchBooksOnLanguageChange();
          },
          error: (error) => {
            logger.error('Error deleting progress:', error);
            this.alertService.open($localize`Failed to reset book progress`, {appearance: 'negative'}).subscribe();
          }
        });
    });
  }

  onParallelTranslationChange($event: boolean) {
    this.parallelTranslationToggle = $event;
    this.applyFiltersAndSort();
  }

  protected setLibraryView(view: LibraryView): void {
    this.libraryView = view;
    this.localStorageService.saveItem('read_library_view', view);
  }

  protected setPrivateView(view: ShelfViewMode): void {
    this.privateView = view;
    this.localStorageService.saveItem('read_private_view', view);
  }

  protected shownTiles(tiles: WorkTile[]): WorkTile[] {
    return tiles.slice(0, this.shownCount);
  }

  /** Read to the end: the bar is full and the tile offers the certificate instead of a place to continue from. */
  protected isFinished(book: Book): boolean {
    return (book.progressPercentage ?? 0) >= 100;
  }

  protected openCertificate(book: Book): void {
    this.certificateBook = book;
    this.popupTemplateStateService.open(this.certificateSheet, 'certificate');
  }

  protected closeCertificate(): void {
    this.popupTemplateStateService.close();
  }

  protected get continueBooks(): Book[] {
    return this.continueReading.filter(book => this.filteredBooks.includes(book)).slice(0, 3);
  }

  /**
   * One tile per work (G14): the editions that passed the filters, grouped by work after the filter so a
   * level filter never hides a work with an edition at that level, then ordered by the edition each tile
   * opens. Continue is a shortcut, not a partition (G3): an open book still stands here, so a one-book
   * account never sees an empty Library.
   */
  protected get shelfTiles(): WorkTile[] {
    return groupIntoWorks(this.filteredBooks, this.tilePreferences).sort((a, b) => this.compareBooks(a.edition, b.edition));
  }

  /**
   * What decides which edition a tile opens: the level filter, then the edition last opened (the server's
   * reading order first, then a place kept on this device), then the level closest at or below the
   * reader's own, then the lowest. A guest gets the original, or the lowest.
   */
  private get tilePreferences(): TilePreferences {
    const level = this.cefrLevelControl.value;
    const lastOpenedRank = new Map<string, number>();
    this.continueReading.forEach((book, index) => lastOpenedRank.set(book.editionSlug, index));
    for (const book of this.filteredBooks) {
      if (!lastOpenedRank.has(book.editionSlug) && this.positionStorage.get(`public:${book.editionSlug}`)) {
        lastOpenedRank.set(book.editionSlug, lastOpenedRank.size);
      }
    }
    return {
      levelFilter: level && level !== 'Any level' ? level : null,
      lastOpenedRank,
      selfLevel: this.selfLevel,
      guest: !this.isAuthenticated,
    };
  }

  /**
   * The line under a cover (G23): language, then the levels the work's editions reach on this shelf with the one
   * honest word for each kind ("Original C1 · Adapted B2", G17), then length.
   */
  protected metaFor(tile: WorkTile): string {
    const book = tile.edition;
    return [this.languageName(book.language), tileEditionsLabel(tile.editions), this.pagesLabel(book.wordCount)].join(' · ');
  }

  /** The list's Level cell: the same edition label the cover carries. */
  protected levelsFor(tile: WorkTile): string {
    return tileEditionsLabel(tile.editions);
  }

  /** The list's second line (G24): the author, and how far in only once the book has been started. */
  protected bylineFor(book: Book): string {
    const progress = Math.round(book.progressPercentage ?? 0);
    return progress > 0 ? $localize`${book.author}:author: · ${progress}:progress:% read` : book.author;
  }

  /** Search and sort act on the private shelf too; level does not, because imports are not levelled. */
  protected get privateShelfBooks(): BookImport[] {
    const books = this.searchTerm
      ? this.privateBooks.filter(book => this.matchesSearch(book.title, book.author))
      : [...this.privateBooks];
    const sortBy = this.sortControl.value;
    if (sortBy === 'Newest first') books.sort((a, b) => (b.publicationYear ?? 0) - (a.publicationYear ?? 0));
    if (sortBy === 'Oldest first') books.sort((a, b) => (a.publicationYear ?? 0) - (b.publicationYear ?? 0));
    if (sortBy === 'Shortest first') books.sort((a, b) => a.wordCount - b.wordCount);
    if (sortBy === 'Longest first') books.sort((a, b) => b.wordCount - a.wordCount);
    return books;
  }

  /** A file the processor could not name yet: it wears the filename in mono on an ink spine. */
  protected isUnnamed(book: BookImport): boolean {
    return book.metadataStatus === BookImportMetadataStatus.PENDING;
  }

  protected clearFilters(): void {
    this.titleFormControl.setValue('');
    this.cefrLevelControl.setValue('Any level', {emitEvent: false});
    this.editionControl.reset('all', {emitEvent: false});
    this.languageControl.reset('', {emitEvent: false});
    this.parallelTranslationToggle = false;
    this.applyFiltersAndSort();
  }

  /** `key` is the work for a library book and the import id for a private one: the same book, the same colour forever. */
  protected bookColor(key: string, coverUrl: string | null = null): string {
    return bookColor(this.hueFor(key, coverUrl));
  }

  /** The Continue bar's fill: the ink the book's cover is printed in (Book Covers 3a). */
  protected continueInk(key: string, coverUrl: string | null): string {
    return bookInk(this.hueFor(key, coverUrl));
  }

  private hueFor(key: string, coverUrl: string | null): BookHue {
    return (coverUrl ? this.sampledHues.get(key) : undefined) ?? hashedBookHue(key);
  }

  /**
   * A spine's colour comes from the palette, its thickness from the id, and its height from the
   * page count within a 142–174px band: two dimensions of variation is what makes a shelf scannable.
   */
  /** The upload's own cover, until the image fails to load once; then the typographic cover stays. */
  protected privateCoverUrl(book: BookImport): string | null {
    return this.failedCovers.has(book.id) ? null : importCoverUrl(book);
  }

  protected coverFailed(id: string): void {
    this.failedCovers.add(id);
  }

  private readonly failedCovers = new Set<string>();

  protected spineStyle(key: string, wordCount: number, coverUrl: string | null = null): Record<string, string> {
    const height = 142 + Math.min(32, Math.max(0, Math.round(wordCount / 3500)));
    return {
      '--book-color': bookColor(this.hueFor(key, coverUrl)),
      '--spine-width': `${hashedSpineWidth(key)}px`,
      '--spine-height': `${height}px`,
    };
  }

  /** Author drops off below 44px: a spine is a handle, not a citation. */
  protected showSpineAuthor(key: string): boolean {
    return hashedSpineWidth(key) >= 44;
  }
}
