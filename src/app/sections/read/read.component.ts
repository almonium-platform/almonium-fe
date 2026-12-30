import {Collection, collectionsOn} from './discovery';
import {LibraryNavComponent} from './library-nav.component';
import {DirectoryService} from './directory/directory.service';
import {Directory, matchingWorks} from './directory/directory';
import {logger} from "../../shared/logger";
import { Component, ElementRef, HostListener, OnDestroy, OnInit, TemplateRef, ViewChild, inject, ChangeDetectionStrategy } from '@angular/core';
import {ReadService} from "./read.service";
import {PersonalShelfComponent} from './personal-shelf.component';
import {Book, BookshelfView, EditionSpelling, ratedLevel} from './book.model';
import {putForward} from './quiet-books';
import {Router, RouterLink} from "@angular/router";
import {TargetLanguageDropdownService} from "../../services/target-language-dropdown.service";
import {FormControl, ReactiveFormsModule} from "@angular/forms";
import {TuiDataListDropdownManager} from "@taiga-ui/kit/directives";
import {BehaviorSubject, debounceTime, forkJoin, of, Subject, Subscription, take} from "rxjs";
import {catchError, distinctUntilChanged, filter, finalize, map, switchMap, takeUntil, tap} from "rxjs/operators";
import {LENGTH_BANDS, LanguageCount, LengthBand, ShelfFilter, TextKind, kindsOn, languageCounts, matchesTerm, pagesOf, passes, spellingChoices} from './shelf-filter';
import {GENRES, PERIODS, SubjectCount, THEMES, placeCounts, placeName, subjectCounts} from './shelf-subjects';
import {CoverArtService} from './book-cover/cover-art.service';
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
import {TilePreferences, WorkTile, byTitle, groupIntoWorks, originalsFirst, recommendedOrder, tileEditionsLabel, tileLevelRange} from './work-tile';
import {editionKindWord} from './edition-kind';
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
/** How many languages a visitor is offered as buttons; the rest of the shelf's languages wait in a list beside them. */
const LANGUAGE_CHIPS = 7;
/** How many genres are buttons; the rest are in a list beside them, as the smaller languages are. */
const GENRE_CHIPS = 6;
/** How many other languages a tile names; more are counted, so the line under a cover is always one line. */
const ALSO_IN_NAMED = 2;
/** Placeholder covers while the first shelf is on its way: two rows of a desktop grid. */
const SKELETON_TILES = 12;

/** A tile with what it says under the cover worked out once, when the shelf changes, and not on every repaint. */
interface ShelfTile extends WorkTile {
  /** "B2" or "B1–C1": the levels of the editions in the language the tile opens; null while nobody has judged them. */
  level: string | null;
  /** The facts after the level, the one to drop first last: the language, the kind of text, the length. */
  facts: string[];
  /** "Also in German, Spanish", "Also in 4 languages": where else the work is read; null on a one-language shelf. */
  also: string | null;
  /** All of it in full, for a tooltip and a screen reader: every edition with its level, every language by name. */
  detail: string;
  /** "Original", "Adapted", "Translation": the text the tile opens. */
  kind: string;
}

@Component({
  selector: 'app-read',
  imports: [
    LibraryNavComponent,
    PersonalShelfComponent,
    RouterLink,
    ReactiveFormsModule,
    SharedLucideIconsModule,
    TuiDataListDropdownManager,
    AsyncPipe,
    DatePipe,
    NgStyle,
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
      if (this.shownCount < this.tiles.length) {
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
  private readonly coverArt = inject(CoverArtService);
  /** The shelf being listened to: a visitor's, or a member's in the language they learn. */
  private shelfSubscription: Subscription | null = null;
  filteredBooks: Book[] = [];
  protected allBooks: Book[] = [];
  protected continueReading: Book[] = [];
  /** The library's tiles, worked out when the shelf or a filter changes. */
  protected tiles: ShelfTile[] = [];
  protected personalShelf: BookshelfView | null = null;
  protected readonly skeletonTiles = Array.from({length: SKELETON_TILES}, (_, index) => index);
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

  @ViewChild('filterSheet') private filterSheet?: ElementRef<HTMLElement>;
  @ViewChild('filtersButton') private filtersButton?: ElementRef<HTMLButtonElement>;
  protected filtersOpen = false;
  protected readonly filtersTitle = $localize`Book filters`;

  titleFormControl = new FormControl<string>('');
  sortParameters: string[] = [DEFAULT_SORT, 'Newest first', 'Oldest first', 'Shortest first', 'Longest first', 'Level: low to high', 'Level: high to low'];
  sortControl = new FormControl<string>(DEFAULT_SORT);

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
  /** The kinds of text wanted; none chosen is every kind. One tap on Originals is "originals only". */
  protected kinds = new Set<TextKind>();
  protected kindChoices: TextKind[] = [];
  /** Whether a translator's work stands on the shelf beside the machine's: the button is then named for both. */
  private humanTranslations = false;
  protected spelling: EditionSpelling | null = null;
  protected spellingOptions: EditionSpelling[] = [];
  private readonly spellingLabels: Partial<Record<EditionSpelling, string>> = {
    'en-GB': $localize`British`,
    'en-US': $localize`American`,
    'pt-BR': $localize`Brazilian`,
    'pt-PT': $localize`European`,
    'de-1996': $localize`Today’s spelling`,
    'de-1901': $localize`Before the 1996 reform`,
  };
  protected length: LengthBand | null = null;
  protected readonly lengthChoices = LENGTH_BANDS;
  private readonly lengthLabels: Record<LengthBand, string> = {
    short: $localize`Under 100 pages`,
    medium: $localize`100–300 pages`,
    long: $localize`Over 300 pages`,
  };
  /**
   * What the book is to be about: a genre, a theme, the country its story is set in, the century. The choices are
   * read off the shelf, so a name with no book under it is never offered, and none are offered until works have
   * been described.
   */
  protected collections: Collection<Book>[] = [];
  protected collection: Collection<Book> | null = null;

  protected selectCollection(row: Collection<Book> | null): void {
    this.collection = row;
    this.applyFiltersAndSort();
  }

  protected genre: string | null = null;
  protected theme: string | null = null;
  protected place: string | null = null;
  protected period: string | null = null;
  protected genreChips: SubjectCount[] = [];
  protected moreGenres: SubjectCount[] = [];
  protected themeChoices: SubjectCount[] = [];
  protected placeChoices: SubjectCount[] = [];
  protected periodChoices: SubjectCount[] = [];
  /** The language a visitor reads in; empty for every language. Remembered on this device. */
  protected language: LanguageCode | '' = '';
  /** The shelf's languages for a visitor: the fullest as buttons, the rest in a list beside them. */
  protected languageChips: LanguageCount[] = [];
  protected moreLanguages: LanguageCount[] = [];
  protected libraryView: LibraryView = this.localStorageService.getItem<string>('read_library_view') === 'list' ? 'list' : 'covers';
  protected privateView: ShelfViewMode = this.localStorageService.getItem<ShelfViewMode>('read_private_view') ?? 'spines';

  loadingSubject$ = new BehaviorSubject<boolean>(false);
  loading$ = this.loadingSubject$.asObservable();

  private readonly directoryService = inject(DirectoryService);
  protected directory: Directory = {authors: [], series: []};
  protected authorSlug = '';

  protected chooseAuthor(slug: string): void {
    this.authorSlug = slug;
    this.applyFiltersAndSort();
  }

  ngOnInit() {
    this.directoryService.index.pipe(takeUntil(this.destroy$)).subscribe({
      next: directory => {
        this.directory = directory;
        if (this.searchTerm || this.authorSlug) this.applyFiltersAndSort(true);
      },
      error: () => { /* Keep ordinary byline search available. */ },
    });
    // the covers are asked for beside the shelf, not after it
    this.coverArt.warm();
    this.searchFromLink();
    const known = this.userInfoService.currentUserInfo;
    if (known) {
      this.enterAs(known.premium);
    } else {
      // Nobody is known to be signed in, so the public shelf is asked for at once and not after the answer to
      // "who is this". When the server has already said nobody, that question is not asked a second time.
      this.language = this.language || this.rememberedLanguage();
      this.fetchPublicBooks();
      if (!this.userInfoService.knownVisitor) {
        this.userInfoService.loadUserInfo().pipe(take(1), takeUntil(this.destroy$)).subscribe(user => {
          if (user) this.enterAs(user.premium);
        });
      }
    }
    this.targetLanguageDropdownService.currentLanguage$.pipe(takeUntil(this.destroy$)).subscribe(language => {
      this.currentLanguage = language;
      this.currentLanguageName = this.languageNameService.getLanguageName(language);
    });
    this.listenToBookSearch();
    this.listenToSortChanges();
  }

  /** A member's page: their shelf in the language they learn, their own books and what they asked for. */
  private enterAs(premium: boolean): void {
    this.isAuthenticated = true;
    this.isPremium = premium;
    this.language = '';
    this.fetchBooksOnLanguageChange();
    this.loadPrivateLibrary();
    this.loadRequests();
  }

  ngOnDestroy() {
    if (this.filtersOpen) document.body.style.overflow = '';
    this.shelfEndObserver?.disconnect();
    this.shelfSubscription?.unsubscribe();
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** What narrows the shelf, as the filter module reads it. */
  private get shelfFilter(): ShelfFilter {
    return {
      language: this.isAuthenticated ? '' : this.language,
      kinds: this.kinds,
      spelling: this.spelling,
      length: this.length,
      parallel: this.parallelTranslationToggle,
      about: {genre: this.genre, theme: this.theme, place: this.place, period: this.period},
      term: this.searchTerm,
    };
  }

  /**
   * Works out the shelf: the editions that pass the filters, then one tile per work, in the chosen order. It runs
   * when the shelf arrives and when a filter or the order changes, and never on a repaint. A shelf that only
   * arrived again (the server's answer after the kept one) leaves the reader where they had scrolled to.
   */
  private applyFiltersAndSort(arrivedAgain = false) {
    const shelfFilter = this.shelfFilter;
    const author = this.directory.authors.find(a => a.slug === this.authorSlug);
    const aliases = matchingWorks(this.directory, shelfFilter.term);
    const withoutTerm = {...shelfFilter, term: ''};
    let books = this.allBooks.filter(book => (!author || author.works.includes(book.workSlug))
      && passes(book, aliases.has(book.workSlug) ? withoutTerm : shelfFilter));
    // a visitor who has asked for nothing is not shown a quiet language; a signed-in reader's shelf is
    // already the language they learn
    if (!this.isAuthenticated) books = putForward(books, Boolean(!!author || shelfFilter.language || shelfFilter.term));

    const collection = this.collection;
    if (collection) books = books.filter(book => collection.works.has(book.workSlug));
    this.filteredBooks = books;

    this.tiles = groupIntoWorks(books, this.tilePreferences)
      .sort((a, b) => this.compareBooks(a.edition, b.edition))
      .map(tile => this.describe(tile));
    if (!arrivedAgain) this.shownCount = LIBRARY_PAGE;
  }

  /** What the shelf offers to choose from, read off the books on it; a choice the shelf lost is let go. */
  private readShelfChoices(): void {
    const counts = languageCounts(this.allBooks);
    this.languageChips = counts.slice(0, LANGUAGE_CHIPS);
    this.moreLanguages = counts.slice(LANGUAGE_CHIPS)
      .sort((a, b) => this.languageName(a.language).localeCompare(this.languageName(b.language)));
    if (this.language && !counts.some(count => count.language === this.language)) this.language = '';

    const shelfLanguage = this.isAuthenticated ? this.currentLanguage : this.language;
    const inLanguage = shelfLanguage ? this.allBooks.filter(book => book.language === shelfLanguage) : this.allBooks;
    this.kindChoices = kindsOn(inLanguage);
    this.humanTranslations = inLanguage.some(book => book.editionType === 'human_translation');
    for (const kind of [...this.kinds]) if (!this.kindChoices.includes(kind)) this.kinds.delete(kind);
    this.spellingOptions = spellingChoices(this.allBooks, shelfLanguage);
    if (this.spelling && !this.spellingOptions.includes(this.spelling)) this.spelling = null;

    // A name is counted over the books it would show: a visitor who has chosen no language is not shown a quiet
    // one, so its books are not counted under a genre or a country until they are.
    const told = this.isAuthenticated ? inLanguage : putForward(inLanguage, Boolean(shelfLanguage));
    this.collections = collectionsOn(told);
    this.collection = this.collections.find(row => row.label === this.collection?.label) ?? null;
    const genres = subjectCounts(told, GENRES);
    this.genreChips = genres.slice(0, GENRE_CHIPS);
    this.moreGenres = genres.slice(GENRE_CHIPS).sort((a, b) => a.label.localeCompare(b.label));
    this.themeChoices = subjectCounts(told, THEMES);
    this.placeChoices = placeCounts(told, place => placeName(place));
    // centuries are offered in their own order, not the fullest first
    const centuries = subjectCounts(told, PERIODS);
    this.periodChoices = PERIODS.flatMap(period => centuries.filter(count => count.key === period.key));
    if (this.genre && !genres.some(count => count.key === this.genre)) this.genre = null;
    if (this.theme && !this.themeChoices.some(count => count.key === this.theme)) this.theme = null;
    if (this.place && !this.placeChoices.some(count => count.key === this.place)) this.place = null;
    if (this.period && !this.periodChoices.some(count => count.key === this.period)) this.period = null;
  }

  /** One genre at a time: a second tap on the chosen one lets it go. */
  protected chooseGenre(key: string): void {
    this.genre = key && this.genre !== key ? key : null;
    this.applyFiltersAndSort();
  }

  /** The list of smaller genres shows the chosen one, or its own name when the choice is a button or nothing. */
  protected get listedGenre(): string {
    return this.moreGenres.some(count => count.key === this.genre) ? this.genre ?? '' : '';
  }

  protected chooseTheme(key: string): void {
    this.theme = key || null;
    this.applyFiltersAndSort();
  }

  protected choosePlace(key: string): void {
    this.place = key || null;
    this.applyFiltersAndSort();
  }

  protected choosePeriod(key: string): void {
    this.period = key || null;
    this.applyFiltersAndSort();
  }

  private chosen(choices: readonly SubjectCount[], key: string | null): string | null {
    return choices.find(count => count.key === key)?.label ?? null;
  }

  /** What a tile says under its cover. */
  private describe(tile: WorkTile): ShelfTile {
    const book = tile.edition;
    const language = this.languageName(book.language);
    const pages = this.pagesLabel(book.wordCount);
    const kind = editionKindWord(book.editionType);
    const others = tile.alsoIn.map(code => this.languageName(code)).join(', ');
    // a shelf in one language, the one a member learns or a visitor picked, need not say so on every tile
    const saysLanguage = this.isAuthenticated ? !!this.currentLanguage && book.language !== this.currentLanguage : book.language !== this.language;
    return {
      ...tile,
      level: tileLevelRange(tile.editions),
      kind,
      facts: [...(saysLanguage ? [language] : []), kind, pages],
      also: this.alsoIn(tile.alsoIn),
      detail: [language, tileEditionsLabel(tile.editions), pages, ...(others ? [$localize`Also in ${others}:languages:`] : [])].join(' · '),
    };
  }

  private alsoIn(languages: LanguageCode[]): string | null {
    if (languages.length === 0) return null;
    if (languages.length > ALSO_IN_NAMED) return $localize`Also in ${languages.length}:count: languages`;
    return $localize`Also in ${languages.map(code => this.languageName(code)).join(', ')}:languages:`;
  }

  private rememberedLanguage(): LanguageCode | '' {
    const kept = this.localStorageService.getItem<string>('read_visitor_language');
    return Object.values(LanguageCode).find(code => code === kept) ?? '';
  }

  protected chooseLanguage(language: LanguageCode | ''): void {
    this.language = language;
    this.localStorageService.saveItem('read_visitor_language', language);
    this.readShelfChoices();
    this.applyFiltersAndSort();
  }

  /** The list of smaller languages shows the chosen one, or its own name when the choice is a button or nothing. */
  protected get listedLanguage(): LanguageCode | '' {
    return this.moreLanguages.some(count => count.language === this.language) ? this.language : '';
  }

  protected toggleKind(kind: TextKind): void {
    if (this.kinds.has(kind)) this.kinds.delete(kind);
    else this.kinds.add(kind);
    // every kind chosen is the same shelf as none chosen, and none chosen reads as it is
    if (this.kinds.size === this.kindChoices.length) this.kinds.clear();
    this.applyFiltersAndSort();
  }

  protected chooseSpelling(spelling: EditionSpelling): void {
    this.spelling = this.spelling === spelling ? null : spelling;
    this.applyFiltersAndSort();
  }

  protected chooseLength(length: LengthBand): void {
    this.length = this.length === length ? null : length;
    this.applyFiltersAndSort();
  }

  /** The shelf's translations are a machine's, and the button says so; with a translator's among them it says "Translations". */
  protected kindLabel(kind: TextKind): string {
    switch (kind) {
      case 'original': return $localize`Originals`;
      case 'adapted': return $localize`Adapted`;
      case 'translation': return this.humanTranslations ? $localize`Translations` : $localize`Machine translations`;
    }
  }

  protected kindHint(kind: TextKind): string {
    switch (kind) {
      case 'original': return $localize`As the author wrote it.`;
      case 'adapted': return $localize`Rewritten to an easier level, the story kept.`;
      case 'translation': return this.humanTranslations ? $localize`Translated into this language.` : $localize`Translated into this language by machine.`;
    }
  }

  protected spellingLabel(spelling: EditionSpelling): string {
    return this.spellingLabels[spelling] ?? spelling;
  }

  protected lengthLabel(length: LengthBand): string {
    return this.lengthLabels[length];
  }

  /** `/read?q=…` opens the library already searched: the landing's own search and its covers hand over this way. */
  private searchFromLink(): void {
    const params = this.router.parseUrl(this.router.url).queryParamMap;
    this.genre = params.get('genre');
    this.theme = params.get('theme');
    this.place = params.get('place');
    this.period = params.get('period');
    this.language = Object.values(LanguageCode).find(code => code === params.get('language')) ?? '';
    if (this.genre || this.theme || this.place || this.period) window.scrollTo(0, 0);
    const query = params.get('q')?.trim();
    if (query) this.titleFormControl.setValue(query);
  }

  private get searchTerm(): string {
    return (this.titleFormControl.value ?? '').trim().toLowerCase();
  }

  private matchesSearch(title: string, author: string | null): boolean {
    return matchesTerm({title, author: author ?? '', hook: null}, this.searchTerm);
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

  protected fetchBooksOnLanguageChange() {
    this.shelfSubscription?.unsubscribe();
    this.shelfSubscription = this.targetLanguageDropdownService.currentLanguage$
      .pipe(
        // The loading row is for a shelf that has to be waited for: one kept from the visit before arrives at once.
        tap(() => this.loadingSubject$.next(true)),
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
              map((view, index) => ({view, arrivedAgain: index > 0})),
              finalize(() => this.loadingSubject$.next(false))
            );
        }),
        takeUntil(this.destroy$)
      )
      .subscribe(({view, arrivedAgain}) => {
        this.loadingSubject$.next(false);
        this.personalShelf = view;
        this.allBooks = [...new Map([...view.favorites, ...view.available, ...view.continueReading].map(book => [book.id, book])).values()];
        this.continueReading = view.continueReading;
        this.readShelfChoices();
        this.applyFiltersAndSort(arrivedAgain);
        this.sampleCoverHues(this.allBooks);
      });
  }

  private fetchPublicBooks() {
    this.loadingSubject$.next(true);
    this.shelfSubscription?.unsubscribe();
    this.shelfSubscription = this.readService.getBooks().pipe(
      catchError(error => {
        logger.error('Error fetching public books:', error);
        return of([] as Book[]);
      }),
      map((books, index) => ({books, arrivedAgain: index > 0})),
      finalize(() => this.loadingSubject$.next(false)),
      takeUntil(this.destroy$),
    ).subscribe(({books, arrivedAgain}) => {
      this.loadingSubject$.next(false);
      this.allBooks = books;
      this.personalShelf = null;
      this.continueReading = [];
      this.readShelfChoices();
      this.applyFiltersAndSort(arrivedAgain);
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

  protected languageName(code: LanguageCode): string {
    return this.languageNameService.getLanguageName(code);
  }

  protected pagesLabel(wordCount: number): string {
    return $localize`${pagesOf(wordCount)}:pages: pp`;
  }

  protected bookAriaLabel(book: {title: string; author: string | null}): string {
    return book.author ? $localize`${book.title}:title: by ${book.author}:author:` : book.title;
  }

  /**
   * Whether anything besides the search narrows the shelf: only then is there something to clear. A visitor's
   * language is not one of them: it is the shelf they chose to stand at, and clearing the filters leaves them there.
   */
  protected get filtersSet(): boolean {
    return this.kinds.size > 0 || this.spelling !== null || this.length !== null || this.parallelTranslationToggle
      || !!this.collection || this.genre !== null || this.theme !== null || this.place !== null || this.period !== null;
  }

  /** How many choices are lit, for the phone's one button: there the lit chips themselves are out of sight. */
  protected get filterCount(): number {
    const single = [this.collection, this.authorSlug, this.spelling, this.length, this.genre, this.theme, this.place, this.period, this.parallelTranslationToggle, !this.isAuthenticated && this.language];
    return this.kinds.size + single.filter(Boolean).length;
  }

  protected openFilters(): void {
    this.filtersOpen = true;
    document.body.style.overflow = 'hidden';
    setTimeout(() => this.filterSheet?.nativeElement.focus());
  }

  protected closeFilters(): void {
    if (!this.filtersOpen) return;
    this.filtersOpen = false;
    document.body.style.overflow = '';
    this.filtersButton?.nativeElement.focus();
  }

  /** Turned or widened past a phone, the choices are back under the search and nothing is over the page. */
  @HostListener('window:resize')
  protected onResize(): void {
    if (this.filtersOpen && window.innerWidth > 600) this.closeFilters();
  }

  /** While the sheet is up, Escape puts it away and Tab goes round inside it. */
  protected onFiltersKey(event: KeyboardEvent): void {
    if (!this.filtersOpen) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.closeFilters();
    }
    if (event.key !== 'Tab') return;
    const sheet = this.filterSheet!.nativeElement;
    const stops = [...sheet.querySelectorAll<HTMLElement>('button, select')].filter(stop => stop.offsetParent !== null);
    const [first, last] = [stops[0], stops[stops.length - 1]];
    if (event.shiftKey && (event.target === first || event.target === sheet)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && event.target === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /** Name what narrowed the shelf. */
  protected get emptyFilterMessage(): string {
    return $localize`Nothing ${this.filterParts.join(' ')}:filters:.`;
  }

  private get filterParts(): string[] {
    const parts: string[] = [];
    if (!this.isAuthenticated && this.language) parts.push($localize`in ${this.languageName(this.language)}:language:`);
    const about = [
      this.collection?.label ?? null,
      this.chosen([...this.genreChips, ...this.moreGenres], this.genre),
      this.chosen(this.themeChoices, this.theme),
    ].filter((label): label is string => label !== null);
    if (this.kinds.size > 0 || about.length > 0) {
      const kinds = this.kindChoices.filter(kind => this.kinds.has(kind)).map(kind => this.kindLabel(kind));
      parts.push($localize`under “${[...about, ...kinds].join(', ')}:kinds:”`);
    }
    const place = this.chosen(this.placeChoices, this.place);
    if (place) parts.push($localize`set in ${place}:place:`);
    const period = this.chosen(this.periodChoices, this.period);
    if (period) parts.push($localize`in the time “${period}:period:”`);
    if (this.spelling) parts.push($localize`in ${this.spellingLabel(this.spelling)}:spelling: spelling`);
    if (this.length) parts.push($localize`of ${this.lengthLabel(this.length).toLowerCase()}:length:`);
    if (this.parallelTranslationToggle) parts.push($localize`with parallel text`);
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
    const slug = this.selectedBook?.editionSlug;
    if (!bookId || !confirm($localize`Reset reading progress for this book?`)) return;
    this.targetLanguageDropdownService.currentLanguage$.pipe(take(1)).subscribe(() => {
      this.readService.deleteProgress(bookId)
        .subscribe({
          next: () => {
            this.positionStorage.forget(`public:${slug}`);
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

  protected shownTiles(tiles: ShelfTile[]): ShelfTile[] {
    return tiles.slice(0, this.shownCount);
  }

  protected openCertificate(book: Book): void {
    this.certificateBook = book;
    this.popupTemplateStateService.open(this.certificateSheet, 'certificate');
  }

  protected closeCertificate(): void {
    this.popupTemplateStateService.close();
  }

  /**
   * What decides which edition a tile opens: the edition last opened (the server's reading order first, then a
   * place kept on this device), then the level closest at or below the reader's own, then the lowest. A guest
   * gets the original, or the lowest.
   */
  private get tilePreferences(): TilePreferences {
    const lastOpenedRank = new Map<string, number>();
    this.continueReading.forEach((book, index) => lastOpenedRank.set(book.editionSlug, index));
    for (const book of this.filteredBooks) {
      if (!lastOpenedRank.has(book.editionSlug) && this.positionStorage.get(`public:${book.editionSlug}`)) {
        lastOpenedRank.set(book.editionSlug, lastOpenedRank.size);
      }
    }
    return {
      lastOpenedRank,
      selfLevel: this.selfLevel,
      guest: !this.isAuthenticated,
    };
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
    this.authorSlug = '';
    this.titleFormControl.setValue('', {emitEvent: false});
    this.kinds.clear();
    this.spelling = null;
    this.length = null;
    this.parallelTranslationToggle = false;
    this.collection = null;
    this.genre = this.theme = this.place = this.period = null;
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
