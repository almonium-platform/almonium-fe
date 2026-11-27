import {logger} from "../../../shared/logger";
import {getErrorMessage, isUnavailableInCountry} from '../../../shared/http-error';
import { ChangeDetectorRef, Component, OnDestroy, OnInit, TemplateRef, ViewChild, inject, ChangeDetectionStrategy } from "@angular/core";
import {filter, finalize, forkJoin, of, Subject, takeUntil} from "rxjs";
import {ActivatedRoute, Router, RouterLink} from "@angular/router";
import {TuiNotificationService} from "@taiga-ui/core/components";
import {TuiHintDirective} from "@taiga-ui/core/portals";
import {ReadService} from "../read.service";
import {Book, BookLanguageVariant} from "../book.model";
import {LanguageCode} from "../../../models/language.enum";
import {TranslationOrder, TranslationOrderStatus, TranslationRequestQuota} from "../translation-order.model";
import {TuiSkeleton} from "@taiga-ui/kit/directives";
import {LanguageNameService} from "../../../services/language-name.service";
import {SharedLucideIconsModule} from "../../../shared/shared-lucide-icons.module";
import {DatePipe} from "@angular/common";
import {catchError, distinctUntilChanged, map, switchMap} from "rxjs/operators";
import {BookCoverComponent} from '../book-cover/book-cover.component';
import {UserInfoService} from '../../../services/user-info.service';
import {PopupTemplateStateService} from '../../../shared/modals/popup-template/popup-template-state.service';
import {SupportedLanguagesService} from '../../../services/supported-langs.service';
import {Language} from '../../../models/language.model';
import {FormsModule} from '@angular/forms';
import {BookChapter, chapterLevelRange, displayChapterTitle} from '../book-chapter.model';
import {ReaderPositionStorage} from '../reader/reader-position-storage.service';
import {editionKind, editionKindLabel} from '../edition-kind';
import {levelRank} from '../work-tile';
import {CoverArtService} from '../book-cover/cover-art.service';
import {PageSeoService} from '../../../shared/seo/page-seo.service';
import {UnavailableInCountryComponent} from '../unavailable/unavailable-in-country.component';
import {RightsReportComponent} from '../rights/rights-report.component';

/** How many contents rows the book page shows before "All N chapters". */
const CONTENTS_PREVIEW_ROWS = 8;

/** A contents row (J1): the chapter, and whether it is the one the reader left off in. */
interface ContentsRow {
  chapter: BookChapter;
  isContinue: boolean;
  /** Rows skipped between this one and the previous, when the Continue row is pinned past the preview. */
  gapBefore: boolean;
}

/** `other` is the one dashed chip that stands for every language not on the reader's fluent list. */
type ChipState = 'reading' | 'available' | 'asked' | 'requestable' | 'other';

interface LanguageChip {
  editionSlug?: string;
  code: LanguageCode | null;
  name: string;
  state: ChipState;
}

/** An edition of the work in the reading language (G15): kind · level, and the hairline of a started one. */
interface EditionChip {
  editionSlug: string;
  label: string;
  selected: boolean;
  /** Percent read, when this reader has started the edition; null otherwise. */
  progress: number | null;
}

@Component({
  selector: 'app-book',
  imports: [
    BookCoverComponent,
    TuiHintDirective,
    SharedLucideIconsModule,
    TuiSkeleton,
    RouterLink,
    DatePipe,
    FormsModule,
    UnavailableInCountryComponent,
    RightsReportComponent,
  ],
  templateUrl: './book.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './book.component.less'
})
export class BookComponent implements OnInit, OnDestroy {
  private activatedRoute = inject(ActivatedRoute);
  private alertService = inject(TuiNotificationService);
  private languageNameService = inject(LanguageNameService);
  private readService = inject(ReadService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private userInfoService = inject(UserInfoService);
  private seo = inject(PageSeoService);
  private popupTemplateStateService = inject(PopupTemplateStateService);
  private supportedLanguagesService = inject(SupportedLanguagesService);
  private positionStorage = inject(ReaderPositionStorage);
  private coverArt = inject(CoverArtService);

  /** Whether this work shows a cover illustration, which a rights report can then be about. */
  protected get hasCoverArt(): boolean {
    return !!this.book?.workSlug && this.coverArt.for(this.book.workSlug) !== null;
  }

  @ViewChild('requestSheet', {static: true}) private requestSheet!: TemplateRef<unknown>;
  @ViewChild('rightsSheet', {static: true}) private rightsSheet!: TemplateRef<unknown>;

  private readonly destroy$ = new Subject<void>();
  protected bookId: string | null = null;
  protected bookSlug: string | null = null;
  protected authenticated = false;
  protected premium = false;
  protected book: Book | null = null;
  protected bookLanguage = "";
  private fluentLanguages: LanguageCode[] = [];
  private supportedLanguages: Language[] = [];
  /** The language picked in the sheet when it was opened from the "another language" chip. */
  protected pickedLanguage: LanguageCode | '' = '';
  /** Every request this reader has open, across books; the cap sheet lists this period's. */
  private orders: TranslationOrder[] = [];
  protected quota: TranslationRequestQuota | null = null;
  protected withdrawing: LanguageCode | null = null;
  protected orderLoading = false;
  protected sheetLanguage: LanguageCode | null = null;
  protected bookLoading = true;
  /** The book answered 451: still under copyright in the reader's country. */
  protected unavailable = false;
  /** The contents (J1): every chapter the processor knows, with its level and description. */
  protected chapters: BookChapter[] = [];
  protected contentsExpanded = false;

  ngOnInit() {
    const user = this.userInfoService.currentUserInfo;
    this.authenticated = user !== null;
    this.premium = user?.premium ?? false;
    this.fluentLanguages = user?.fluentLangs ?? [];
    this.supportedLanguagesService.supportedLanguages$.pipe(takeUntil(this.destroy$)).subscribe(languages => {
      if (languages) this.supportedLanguages = languages;
    });

    this.activatedRoute.paramMap
      .pipe(
        map(params => params.get('slug')),
        filter((slug): slug is string => slug !== null && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)),
        distinctUntilChanged(),
        switchMap(slug => {
          logger.debug(`Route changed or initial load. Fetching book slug: ${slug}`);
          this.bookSlug = slug;
          this.unavailable = false;
          return this.readService.getPublicBook(slug).pipe(
            catchError(error => {
              this.book = null;
              if (isUnavailableInCountry(error)) {
                this.unavailable = true;
                this.cdr.detectChanges();
                return of(null);
              }
              logger.error(`Failed to fetch book data for slug ${slug}:`, error);
              this.alertService.open($localize`Failed to load book details.`, {appearance: 'negative'}).subscribe();
              this.book = null;
              this.cdr.detectChanges();
              return of(null);
            })
          );
        }),
        takeUntil(this.destroy$)
      )
      .subscribe(book => {
        this.bookLoading = false;
        if (book) {
          this.book = book;
          this.bookId = book.id;
          this.describePage(book);
          this.bookLanguage = this.languageNameService.getLanguageName(book.language);
          logger.debug(`Successfully loaded book: ${book.title}`);
          this.loadRequests();
          this.loadChapters(book.editionSlug);
          this.cdr.detectChanges();
        }
      });
  }

  ngOnDestroy() {
    this.seo.clear();
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** Title, description, canonical URL and the schema.org Book a search result is built from (docs/SEO.md). */
  private describePage(book: Book): void {
    const path = `/books/${book.editionSlug}`;
    const description = book.description || $localize`Read ${book.title}:title: by ${book.author}:author: on Almonium.`;
    this.seo.describe({
      title: $localize`${book.title}:title: by ${book.author}:author: | Almonium`,
      description,
      path,
      image: book.coverUrl,
      structuredData: {
        '@type': 'Book',
        name: book.title,
        author: {'@type': 'Person', name: book.author},
        description,
        inLanguage: book.language.toLowerCase(),
        educationalLevel: book.cefrLevel,
        url: PageSeoService.url(path),
        ...(book.coverUrl ? {image: book.coverUrl} : {}),
      },
    });
  }

  get actionBtnLabel() {
    return this.book?.progressPercentage ? $localize`Continue reading` : $localize`Start reading`;
  }

  protected get bookmarkLabel(): string {
    return this.book?.favorite ? $localize`Remove from favourites` : $localize`Add to favourites`;
  }

  /**
   * The book page is public, so request state comes from the reader's own orders rather
   * than the book projection. Without this the chips would vanish on every reload.
   */
  private loadRequests() {
    if (!this.authenticated) {
      this.orders = [];
      return;
    }
    forkJoin({
      orders: this.readService.getTranslationOrders().pipe(catchError(() => of([] as TranslationOrder[]))),
      quota: this.readService.getTranslationRequestQuota().pipe(catchError(() => of(null))),
    }).pipe(takeUntil(this.destroy$)).subscribe(({orders, quota}) => {
      this.orders = orders;
      this.quota = quota;
      this.cdr.detectChanges();
    });
  }

  /** Chapter information is optional: without it the page still reads and opens. */
  private loadChapters(slug: string): void {
    this.chapters = [];
    this.contentsExpanded = false;
    this.readService.getPublicChapters(slug).pipe(takeUntil(this.destroy$)).subscribe({
      next: chapters => {
        if (this.bookSlug !== slug) return;
        this.chapters = [...chapters].sort((a, b) => a.sequence - b.sequence);
        this.cdr.detectChanges();
      },
      error: () => logger.warn('Chapter information is unavailable for the book page.'),
    });
  }

  protected chapterTitle(chapter: BookChapter): string {
    return displayChapterTitle(chapter.title);
  }

  protected get levelRange(): string | null {
    return chapterLevelRange(this.chapters);
  }

  /** The chapter this reader left off in on this device; the Continue row is member-only. */
  private get continueSequence(): number | null {
    if (!this.authenticated || !this.bookSlug) return null;
    const chapter = this.positionStorage.get(`public:${this.bookSlug}`)?.chapter ?? null;
    return chapter !== null && this.chapters.some(item => item.sequence === chapter) ? chapter : null;
  }

  /** The first rows, and the Continue row pinned into view when it lies past them. */
  protected get contentsRows(): ContentsRow[] {
    const continueAt = this.continueSequence;
    const rows = this.chapters.map(chapter => ({chapter, isContinue: chapter.sequence === continueAt, gapBefore: false}));
    if (this.contentsExpanded || rows.length <= CONTENTS_PREVIEW_ROWS) return rows;
    const preview = rows.slice(0, CONTENTS_PREVIEW_ROWS);
    const pinned = rows.slice(CONTENTS_PREVIEW_ROWS).find(row => row.isContinue);
    return pinned ? [...preview, {...pinned, gapBefore: true}] : preview;
  }

  protected get hiddenChapterCount(): number {
    return this.contentsExpanded ? 0 : Math.max(0, this.chapters.length - this.contentsRows.length);
  }

  protected chapterLink(chapter: BookChapter): string[] {
    return ['/books', this.bookSlug ?? '', String(chapter.sequence)];
  }

  private get originalBookId(): string | null {
    return this.book?.originalId ?? this.bookId;
  }

  /** Requests open on this book, by language. */
  private get askedHere(): LanguageCode[] {
    const originalId = this.originalBookId;
    return this.orders
      .filter(order => order.bookId === originalId && order.status === TranslationOrderStatus.ASKED)
      .map(order => order.language);
  }

  get pages() {
    if (this.book?.wordCount) {
      const pages = Math.ceil(this.book.wordCount / 250);
      return pages > 0 ? pages : 1;
    }
    return 0;
  }

  protected languageName(code: LanguageCode): string {
    return this.languageNameService.getLanguageName(code);
  }

  /**
   * The Edition row (G15): the work's editions in the reading language, the original first and the rest by
   * level, this one solid, the others one tap away. It shows only when there are two or more; a
   * single-edition work has no row.
   */
  protected get editionChips(): EditionChip[] {
    const book = this.book;
    if (!book) return [];
    const editions = book.languageVariants
      .filter(variant => variant.language === book.language)
      .sort((a, b) => Number(editionKind(a.editionType) !== 'original') - Number(editionKind(b.editionType) !== 'original') || levelRank(a.cefrLevel) - levelRank(b.cefrLevel));
    if (editions.length < 2) return [];
    return editions.map(edition => ({
      editionSlug: edition.editionSlug,
      label: [editionKindLabel(edition.editionType, edition.literaryRegister), edition.cefrLevel].filter(Boolean).join(' · '),
      selected: edition.id === book.id,
      progress: this.editionProgress(edition),
    }));
  }

  /** Editorial's one sentence about the edition being read, under its chip; nothing when editorial wrote none. */
  protected get editionNote(): string | null {
    const book = this.book;
    const note = book?.languageVariants.find(variant => variant.id === book.id)?.editionNote?.trim() ?? '';
    return note.length > 0 ? note : null;
  }

  /** Progress is per edition: the server's figure for this one, the place kept on this device for any. */
  private editionProgress(edition: BookLanguageVariant): number | null {
    const device = this.positionStorage.get(`public:${edition.editionSlug}`)?.percentage ?? null;
    const server = edition.id === this.book?.id ? this.book.progressPercentage : null;
    const progress = Math.max(server ?? 0, device ?? 0);
    return progress > 0 ? progress : null;
  }

  /** Companions are the work's editions in other languages; same-language editions are the Edition row. */
  private get companions(): BookLanguageVariant[] {
    const book = this.book;
    return book ? book.languageVariants.filter(variant => variant.id !== book.id && variant.language !== book.language) : [];
  }

  /**
   * Solid is the pair the reader will open, outline is one tap to switch, dashed with a plus is
   * requestable: only languages on the fluent list, only on library books, and only when signed in.
   * A chip is the language's name; the level joins it only when the language has two editions here.
   */
  protected get languageChips(): LanguageChip[] {
    const book = this.book;
    if (!book) return [];
    const variants = this.companions;
    const available = variants.map(variant => variant.language);
    const defaultPair = this.fluentLanguages.find(language => available.includes(language)) ?? available[0] ?? null;
    const chips: LanguageChip[] = variants.map(variant => ({
      code: variant.language,
      editionSlug: variant.editionSlug,
      name: available.filter(language => language === variant.language).length > 1 && variant.cefrLevel
        ? `${this.languageName(variant.language)} · ${variant.cefrLevel}`
        : this.languageName(variant.language),
      state: variant.language === defaultPair ? 'reading' : 'available',
    }));
    if (!this.authenticated) return chips;
    const asked = this.askedHere;
    for (const code of asked) {
      chips.push({code, name: this.languageName(code), state: 'asked'});
    }
    for (const code of this.fluentLanguages) {
      if (code === book.language || available.includes(code) || asked.includes(code)) continue;
      chips.push({code, name: this.languageName(code), state: 'requestable'});
    }
    if (this.otherLanguages.length > 0) {
      chips.push({code: null, name: $localize`Another language`, state: 'other'});
    }
    return chips;
  }

  /** Every supported language the book is not in, does not have, and nobody here has asked for or is fluent in. */
  protected get otherLanguages(): Language[] {
    const book = this.book;
    if (!book || !this.authenticated) return [];
    const taken = new Set<LanguageCode>([
      book.language,
      ...book.languageVariants.map(variant => variant.language),
      ...this.askedHere,
      ...this.fluentLanguages,
    ]);
    return this.supportedLanguages.filter(language => !taken.has(language.code));
  }

  /**
   * Alignment follows the source (G15): a companion translated from another edition of the work lines up
   * with that one, not with this text. The language exists, only the pairing is loose, so this is a grey
   * line rather than a dashed chip.
   */
  protected get alignmentNotes(): string[] {
    const book = this.book;
    if (!book) return [];
    const thisKind = editionKind(book.languageVariants.find(variant => variant.id === book.id)?.editionType);
    const sameLanguageSlugs = new Set(book.languageVariants.filter(variant => variant.language === book.language).map(variant => variant.editionSlug));
    const notes: string[] = [];
    for (const companion of this.companions) {
      const source = companion.sourceEditionSlug;
      if (!source || source === book.editionSlug || !sameLanguageSlugs.has(source)) continue;
      const name = this.languageName(companion.language);
      notes.push(thisKind === 'adapted'
        ? $localize`${name}:language: follows the original text, not this adaptation.`
        : $localize`${name}:language: follows another edition of this book, not this one.`);
    }
    return notes;
  }

  protected get parallelNote(): string | null {
    const requestable = this.languageChips.filter(chip => chip.state === 'requestable');
    if (requestable.length === 0) {
      return this.otherLanguages.length > 0 ? $localize`Missing a language you read? You can ask for it.` : null;
    }
    const names = requestable.map(chip => chip.name);
    return names.length === 1
      ? $localize`${names[0]}:language: is not aligned for this book yet. You can ask for it.`
      : $localize`${names.join(', ')}:languages: are not aligned for this book yet. You can ask for them.`;
  }

  // --- The request sheet (G7) ---

  protected openRequestSheet(language: LanguageCode | null): void {
    if (!this.authenticated) {
      void this.router.navigate(['/auth'], {queryParams: {returnUrl: `/books/${this.bookSlug}`}});
      return;
    }
    this.sheetLanguage = language;
    this.pickedLanguage = '';
    this.popupTemplateStateService.open(this.requestSheet, 'translation-request');
  }

  /** The picker settles the sheet on a language; from there it is the same ask as a fluent chip. */
  protected pickLanguage(code: LanguageCode | ''): void {
    this.pickedLanguage = code;
    this.sheetLanguage = code || null;
  }

  protected closeSheet(): void {
    this.popupTemplateStateService.close();
    this.sheetLanguage = null;
    this.pickedLanguage = '';
  }

  protected get atRequestCap(): boolean {
    const quota = this.quota;
    return quota !== null && quota.limit >= 0 && quota.used >= quota.limit;
  }

  /** The requests that spent this period's allowance, oldest first. */
  protected get periodOrders(): TranslationOrder[] {
    const quota = this.quota;
    if (!quota) return [];
    const start = new Date(quota.periodStartsAt).getTime();
    return this.orders
      .filter(order => order.status === TranslationOrderStatus.ASKED && new Date(order.createdAt).getTime() >= start)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  }

  private get periodMonth(): string {
    return new Intl.DateTimeFormat(undefined, {month: 'long'}).format(new Date());
  }

  protected requestUseLabel(): string | null {
    const quota = this.quota;
    if (!quota || quota.limit < 0) return null;
    const next = quota.used + 1;
    const month = this.periodMonth;
    return quota.limit === 1
      ? $localize`This uses your one request for ${month}:month:.`
      : $localize`This uses ${next}:next: of your ${quota.limit}:limit: requests for ${month}:month:.`;
  }

  protected requestButtonLabel(language: LanguageCode): string {
    return this.orderLoading ? $localize`Requesting…` : $localize`Request ${this.languageName(language)}:language:`;
  }

  protected get capTitle(): string {
    const month = this.periodMonth;
    return this.quota?.limit === 1
      ? $localize`You have used your ${month}:month: request`
      : $localize`You have used your ${month}:month: requests`;
  }

  protected get capCopy(): string {
    const resets = this.quota
      ? new Intl.DateTimeFormat(undefined, {day: 'numeric', month: 'long'}).format(new Date(this.quota.periodEndsAt))
      : '';
    const first = this.periodOrders[0];
    if (first && this.periodOrders.length === 1) {
      return $localize`It went to ${this.languageName(first.language)}:language: on ${first.bookTitle}:book:. Withdraw that one to spend it here instead, or ask again on ${resets}:date:.`;
    }
    return $localize`Withdraw one of them to spend it here instead, or ask again on ${resets}:date:.`;
  }

  protected confirmRequest(): void {
    const language = this.sheetLanguage;
    const id = this.originalBookId;
    if (!language || !id || this.orderLoading) return;
    this.orderLoading = true;
    this.readService.orderTranslation(id, language)
      .pipe(finalize(() => this.orderLoading = false))
      .subscribe({
        next: () => {
          this.closeSheet();
          this.alertService.open($localize`Translation requested`, {appearance: 'positive'}).subscribe();
          this.loadRequests();
        },
        error: (error) => {
          logger.error('Failed to order translation:', error);
          this.alertService.open(getErrorMessage(error, $localize`Couldn't request the translation`), {appearance: 'negative'}).subscribe();
        }
      });
  }

  protected withdrawFromSheet(order: TranslationOrder): void {
    this.withdrawing = order.language;
    this.readService.cancelTranslationOrder(order.bookId, order.language)
      .pipe(finalize(() => this.withdrawing = null))
      .subscribe({
        next: () => {
          this.orders = this.orders.filter(o => o.id !== order.id);
          if (this.quota) this.quota = {...this.quota, used: Math.max(0, this.quota.used - 1)};
          this.cdr.detectChanges();
        },
        error: (error) => this.alertService.open(getErrorMessage(error, $localize`Couldn't withdraw the request`), {appearance: 'negative'}).subscribe(),
      });
  }

  cancelOrder(language: LanguageCode) {
    const id = this.originalBookId;
    if (!this.book || !id) {
      return;
    }
    this.withdrawing = language;
    this.readService.cancelTranslationOrder(id, language)
      .pipe(finalize(() => {
        this.withdrawing = null;
      }))
      .subscribe({
        next: () => {
          this.orders = this.orders.filter(order => !(order.bookId === id && order.language === language));
          if (this.quota) this.quota = {...this.quota, used: Math.max(0, this.quota.used - 1)};
          this.alertService.open($localize`Translation request withdrawn`, {appearance: 'positive'}).subscribe();
        }, error: (error) => {
          logger.error('Failed to withdraw translation request:', error);
          this.alertService.open(getErrorMessage(error, $localize`Couldn't withdraw translation request`), {appearance: 'negative'}).subscribe();
        }
      });
  }

  // --- The report button ---

  /** Open to guests too: anyone who sees the book can say its rights are wrong. */
  protected openRightsReport(): void {
    this.popupTemplateStateService.open(this.rightsSheet, 'rights-report');
  }

  protected closeRightsReport(): void {
    this.popupTemplateStateService.close();
  }

  // --- Favourites ---

  private favoriteBlocked = false;

  onBookmarkClick() {
    if (!this.authenticated) {
      void this.router.navigate(['/auth'], {queryParams: {returnUrl: `/books/${this.bookSlug}`}});
      return;
    }
    if (!this.book || this.favoriteBlocked || !this.bookId) {
      return;
    }

    let message: string;
    this.favoriteBlocked = true;
    if (!this.book?.favorite) {
      message = $localize`Added to favorites`;
      this.readService.favoriteBook(this.bookId, this.book?.language)
        .pipe(finalize(() => this.favoriteBlocked = false))
        .subscribe({
          next: () => {
            this.alertService.open(message, {appearance: 'positive'}).subscribe();
            this.book!.favorite = true;
            this.cdr.detectChanges();
          }, error: (error) => {
            logger.error('Failed to add to favorites:', error);
            this.alertService.open(getErrorMessage(error, $localize`Couldn't add to favorites`), {appearance: 'negative'}).subscribe();
          }
        });
    } else {
      message = $localize`Removed from favorites`;
      this.readService.unfavoriteBook(this.bookId, this.book?.language)
        .pipe(finalize(() => this.favoriteBlocked = false))
        .subscribe({
          next: () => {
            this.alertService.open(message, {appearance: 'positive'}).subscribe();
            this.book!.favorite = false;
            this.cdr.detectChanges();
          }, error: (error) => {
            logger.error('Failed to add to favorites:', error);
            this.alertService.open(getErrorMessage(error, $localize`Couldn't remove favorites`), {appearance: 'negative'}).subscribe();
          }
        });
    }
  }

  get bookmarkIcon() {
    if (this.book?.favorite) {
      return 'bookmark-check';
    }
    return 'bookmark';
  }

  goToReader() {
    void this.router.navigate([`/reader/${this.bookSlug}`]).then();
  }
}
