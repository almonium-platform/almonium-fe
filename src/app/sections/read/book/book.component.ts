import {ChatShareService} from '../../social/share/chat-share.service';
import {discover, Match, Tag} from '../discovery';
import {ConnectionsComponent} from '../directory/connections.component';
import {logger} from "../../../shared/logger";
import {getErrorMessage, isUnavailableInCountry} from '../../../shared/http-error';
import { ChangeDetectorRef, Component, OnDestroy, OnInit, TemplateRef, ViewChild, inject, ChangeDetectionStrategy } from "@angular/core";
import {filter, finalize, forkJoin, of, Subject, takeUntil, timer} from "rxjs";
import {ActivatedRoute, Router, RouterLink} from "@angular/router";
import {TuiNotificationService} from "@taiga-ui/core/components";
import {TuiHintDirective} from "@taiga-ui/core/portals";
import {ReadService} from "../read.service";
import {EditionWants, readersLabel} from "../wanted/wanted.model";
import {WantedService} from "../wanted/wanted.service";
import {EditionPrice, EditionPriceService} from "../edition-price.service";
import {Book, BookLanguageVariant, ratedLevel, sampleLabel} from "../book.model";
import {LanguageCode} from "../../../models/language.enum";
import {TranslationOrder, TranslationOrderStatus, TranslationRequestQuota} from "../translation-order.model";
import {LoadingIndicatorComponent} from '../../../shared/loading-indicator/loading-indicator.component';
import {LanguageNameService} from "../../../services/language-name.service";
import {SharedLucideIconsModule} from "../../../shared/shared-lucide-icons.module";
import {catchError, distinctUntilChanged, map, switchMap} from "rxjs/operators";
import {BookCoverComponent} from '../book-cover/book-cover.component';
import {UserInfoService} from '../../../services/user-info.service';
import {PopupTemplateStateService} from '../../../shared/modals/popup-template/popup-template-state.service';
import {BookChapter, chapterLevelRange} from '../book-chapter.model';
import {ChapterGroup, groupBookChapters, groupLevel, groupTitle, partLabel} from '../chapter-outline';
import {ReaderPositionStorage} from '../reader/reader-position-storage.service';
import {editionKind, editionKindLabel} from '../edition-kind';
import {ownLanguage} from '../own-language';
import {levelRank} from '../work-tile';
import {textFacts} from '../words-needed/words-needed.component';
import {compareVocabulary, KNOWN_PERCENT} from '../vocabulary-profile';
import {CoverArtService} from '../book-cover/cover-art.service';
import {PageSeoService} from '../../../shared/seo/page-seo.service';
import {UnavailableInCountryComponent} from '../unavailable/unavailable-in-country.component';
import {RightsReportComponent} from '../rights/rights-report.component';

/** An unknown level has rank zero for matching, but belongs after C2 in these lists. */
function levelOrder(level: string | null | undefined): number {
  return levelRank(level) || Number.MAX_SAFE_INTEGER;
}

/** How many contents rows the book page shows before "All N chapters". */
const CONTENTS_PREVIEW_ROWS = 8;

/** A contents row (J1): the chapter, and whether it holds the place where the reader left off. */
interface ContentsRow {
  group: ChapterGroup<BookChapter>;
  isContinue: boolean;
  /** Whether a chapter in parts shows them. */
  open: boolean;
  /** Rows skipped between this one and the previous, when the Continue row is pinned past the preview. */
  gapBefore: boolean;
}

/** `other` is the one dashed chip that stands for every language not on the reader's fluent list. */
type ChipState = 'reading' | 'available' | 'asked' | 'paid';

/** One edition this book does not have yet, in a language the reader reads (W11). */
interface NotMadeRow {
  code: LanguageCode;
  title: string;
  readers: number | null;
  wanted: boolean;
  action: 'request' | 'want';
  /** What having it made now costs this reader, when that is offered for this book; null hides the offer. */
  price: string | null;
}

/**
 * The button under "Start reading": this book beside the reader's own language. It opens the pair when the
 * edition exists; when it does not, it has the edition made, as part of the plan or for the price shown.
 */
interface OwnLanguageAction {
  label: string;
  /** The edition to open beside this one; null when it has yet to be made. */
  editionSlug: string | null;
  /** The row of "Not made yet" this button stands for, when the edition has yet to be made. */
  row: NotMadeRow | null;
}

interface LanguageChip {
  editionSlug?: string;
  code: LanguageCode | null;
  name: string;
  state: ChipState;
}

/** An edition of the work in the reading language: what it is, its level, and the vocabulary it asks for. */
interface EditionRow {
  editionSlug: string;
  kind: string;
  level: string;
  /** "first chapter", for a level that holds nothing more yet. */
  sample: string | null;
  selected: boolean;
  /** Percent read, when this reader has started the edition; null otherwise. */
  progress: number | null;
  /** The words it asks for, rounded; empty until they are counted. */
  words: string;
  /** That figure against the edition that asks for the most; null until it is counted. */
  width: number | null;
}

@Component({
  selector: 'app-book',
  imports: [
    ConnectionsComponent,
    BookCoverComponent,
    TuiHintDirective,
    SharedLucideIconsModule,
    LoadingIndicatorComponent,
    RouterLink,
    UnavailableInCountryComponent,
    RightsReportComponent,
  ],
  templateUrl: './book.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './book.component.less'
})
export class BookComponent implements OnInit, OnDestroy {
  protected readonly chatShare = inject(ChatShareService);
  private activatedRoute = inject(ActivatedRoute);
  private alertService = inject(TuiNotificationService);
  private languageNameService = inject(LanguageNameService);
  private readService = inject(ReadService);
  private wantedService = inject(WantedService);
  private editionPriceService = inject(EditionPriceService);
  private router = inject(Router);
  private cdr = inject(ChangeDetectorRef);
  private userInfoService = inject(UserInfoService);
  private seo = inject(PageSeoService);
  private popupTemplateStateService = inject(PopupTemplateStateService);
  private positionStorage = inject(ReaderPositionStorage);
  private coverArt = inject(CoverArtService);

  /** Whether this work shows a cover illustration, which a rights report can then be about. */
  protected get hasCoverArt(): boolean {
    return !!this.book?.workSlug && this.coverArt.for(this.book.workSlug) !== null;
  }

  @ViewChild('requestSheet', {static: true}) private requestSheet!: TemplateRef<unknown>;
  @ViewChild('buySheet', {static: true}) private buySheet!: TemplateRef<unknown>;
  @ViewChild('rightsSheet', {static: true}) private rightsSheet!: TemplateRef<unknown>;

  private readonly destroy$ = new Subject<void>();
  protected bookId: string | null = null;
  protected bookSlug: string | null = null;
  protected authenticated = false;
  protected premium = false;
  protected book: Book | null = null;
  protected bookLanguage = "";
  private fluentLanguages: LanguageCode[] = [];
  private interfaceLanguage: string | null = null;
  /** Who wants this work in the languages it is not in yet, and what a want is placed against. */
  private editionWants: EditionWants | null = null;
  protected wantBusy: LanguageCode | null = null;
  /** Every request this reader has open, across books; the cap sheet lists this period's. */
  private orders: TranslationOrder[] = [];
  protected quota: TranslationRequestQuota | null = null;
  protected withdrawing: LanguageCode | null = null;
  protected orderLoading = false;
  protected sheetLanguage: LanguageCode | null = null;
  /** What having a missing edition made costs here; null where it is not sold or Paddle did not say. */
  private editionPrice: EditionPrice | null = null;
  /** The reader's first payment comes with a month of Premium. */
  protected editionGift = false;
  protected buyLanguage: LanguageCode | null = null;
  protected buying = false;
  /** Languages paid for on the way back from checkout, before the payment has reached our own records. */
  private justPaid: LanguageCode[] = [];
  protected bookLoading = true;
  /** The book answered 451: still under copyright in the reader's country. */
  protected unavailable = false;
  /** The contents (J1): every chapter the processor knows, with its level and description. */
  protected chapters: BookChapter[] = [];
  protected chapterGroups: ChapterGroup<BookChapter>[] = [];
  protected contentsExpanded = false;
  /** Chapters the reader opened or closed, by number; the rest open only where the reader left off. */
  private readonly toggled = new Map<number, boolean>();

  private readonly discoverySource = new Subject<Book>();
  protected links: Tag[] = [];
  protected similar: Match<Book>[] = [];
  protected translations: Book[] = [];
  protected readonly ratedLevel = ratedLevel;

  protected subjectParams(tag: Tag) {
    return {[tag.kind]: tag.key, language: this.book?.language};
  }

  ngOnInit() {
    const user = this.userInfoService.currentUserInfo;
    this.authenticated = user !== null;
    this.premium = user?.premium ?? false;
    this.fluentLanguages = user?.fluentLangs ?? [];
    this.interfaceLanguage = user?.uiLang ?? null;
    this.discoverySource.pipe(
      switchMap(book => {
        const level = user?.learners?.find(item => item.language === book.language)?.selfReportedLevel;
        return this.readService.getBooks().pipe(
          map(shelf => ({
            ...discover(book, shelf, level),
            translations: shelf
              .filter(edition => edition.workSlug === book.workSlug && edition.isTranslation && edition.language !== book.language)
              .sort((a, b) => levelOrder(ratedLevel(a)) - levelOrder(ratedLevel(b))),
          })),
          catchError(() => of({links: [], similar: [], translations: []})),
        );
      }),
      takeUntil(this.destroy$),
    ).subscribe(({links, similar, translations}) => {
      this.translations = translations;
      this.links = links;
      this.similar = similar;
      this.cdr.markForCheck();
    });
    this.activatedRoute.paramMap
      .pipe(
        map(params => params.get('slug')),
        filter((slug): slug is string => slug !== null && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)),
        distinctUntilChanged(),
        switchMap(slug => {
          logger.debug(`Route changed or initial load. Fetching book slug: ${slug}`);
          // Keep the displayed book and its links together until the next edition arrives.
          this.bookLoading = true;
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
              this.bookLoading = false;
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
          // Recommendations open a different work from the foot of the page.
          if (this.book && this.book.workSlug !== book.workSlug) window.scrollTo(0, 0);
          this.bookSlug = book.editionSlug;
          this.book = book;
          this.bookId = book.id;
          this.justRemoved = false;
          book.onShelf = undefined;
          if (user?.learners?.some(learner => learner.language === book.language)) {
            this.readService.getBookById(book.id, book.language).pipe(takeUntil(this.destroy$)).subscribe({
              next: personal => {
                if (this.book !== book) return;
                book.onShelf = personal.onShelf;
                book.favorite = personal.favorite;
                book.progressPercentage = personal.progressPercentage;
                this.cdr.markForCheck();
              },
              error: error => logger.error('Could not load shelf membership', error),
            });
          }
          this.links = [];
          this.similar = [];
          this.translations = [];
          this.discoverySource.next(book);
          this.describePage(book);
          this.loadEditionWants();
          this.bookLanguage = this.languageNameService.getLanguageName(book.language);
          logger.debug(`Successfully loaded book: ${book.title}`);
          this.welcomeBackFromCheckout();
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
    const description = book.whyRead ?? (book.description || $localize`Read ${book.title}:title: by ${book.author}:author: on Almonium.`);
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
    this.loadEditionOffer();
  }

  /** What having a missing edition made costs this reader, and whether the first one brings a month of Premium. */
  private loadEditionOffer(): void {
    forkJoin({
      price: this.editionPriceService.price$,
      offer: this.readService.getEditionOffer().pipe(catchError(() => of({sold: false, premiumGift: false}))),
    }).pipe(takeUntil(this.destroy$)).subscribe(({price, offer}) => {
      this.editionPrice = offer.sold ? price : null;
      this.editionGift = offer.premiumGift;
      this.cdr.detectChanges();
    });
  }

  /** Back from checkout: the payment is made, and the edition is on its way before our records say so. */
  private welcomeBackFromCheckout(): void {
    const made = this.activatedRoute.snapshot.queryParamMap.get('made');
    if (!made) return;
    const language = (Object.values(LanguageCode) as string[]).includes(made) ? made as LanguageCode : null;
    void this.router.navigate([], {relativeTo: this.activatedRoute, queryParams: {made: null}, queryParamsHandling: 'merge', replaceUrl: true});
    if (!language) return;
    this.justPaid = [language];
    this.alertService.open(
      $localize`Payment received. We’re making the ${this.languageName(language)}:language: translation and will email you when it’s ready.`,
      {appearance: 'positive', autoClose: 9000},
    ).subscribe();
  }

  /** Chapter information is optional: without it the page still reads and opens. */
  private loadChapters(slug: string): void {
    this.chapters = [];
    this.chapterGroups = [];
    this.toggled.clear();
    this.contentsExpanded = false;
    this.readService.getChapters({slug: slug}).pipe(takeUntil(this.destroy$)).subscribe({
      next: chapters => {
        if (this.bookSlug !== slug) return;
        this.chapters = chapters;
        this.chapterGroups = groupBookChapters(chapters);
        this.cdr.detectChanges();
      },
      error: () => logger.warn('Chapter information is unavailable for the book page.'),
    });
  }

  protected readonly groupTitle = groupTitle;
  protected readonly groupLevel = groupLevel;
  protected readonly partLabel = partLabel;

  protected toggleParts(row: ContentsRow): void {
    this.toggled.set(row.group.number, !row.open);
  }

  protected get levelRange(): string | null {
    return chapterLevelRange(this.chapters);
  }

  /** The chapter this reader left off in on this device; the Continue row is member-only. */
  protected get continueSequence(): number | null {
    if (!this.authenticated || !this.bookSlug) return null;
    const chapter = this.positionStorage.get(`public:${this.bookSlug}`)?.chapter ?? null;
    return chapter !== null && this.chapters.some(item => item.sequence === chapter) ? chapter : null;
  }

  /** The first rows, and the Continue row pinned into view when it lies past them. */
  protected get contentsRows(): ContentsRow[] {
    const continueAt = this.continueSequence;
    const rows = this.chapterGroups.map(group => {
      const isContinue = group.parts.some(chapter => chapter.sequence === continueAt);
      // A book of one long chapter has nothing else to list.
      const open = group.parts.length > 1 && (this.toggled.get(group.number) ?? (isContinue || this.chapterGroups.length === 1));
      return {group, isContinue, open, gapBefore: false};
    });
    if (this.contentsExpanded || rows.length <= CONTENTS_PREVIEW_ROWS) return rows;
    const preview = rows.slice(0, CONTENTS_PREVIEW_ROWS);
    const pinned = rows.slice(CONTENTS_PREVIEW_ROWS).find(row => row.isContinue);
    return pinned ? [...preview, {...pinned, gapBefore: true}] : preview;
  }

  protected get hiddenChapterCount(): number {
    return this.contentsExpanded ? 0 : Math.max(0, this.chapterGroups.length - this.contentsRows.length);
  }

  protected chapterLink(chapter: BookChapter): string[] {
    return ['/books', this.bookSlug ?? '', String(chapter.sequence)];
  }

  protected get originalEdition(): BookLanguageVariant | undefined {
    return this.book?.languageVariants.find(variant => variant.editionType === 'original');
  }

  private get originalBookId(): string | null {
    return this.originalEdition?.id
      ?? this.book?.originalId ?? this.bookId;
  }

  /** Requests open on this book, by language. */
  private get askedHere(): LanguageCode[] {
    const originalId = this.originalBookId;
    return this.orders
      .filter(order => order.bookId === originalId && order.status === TranslationOrderStatus.ASKED)
      .map(order => order.language);
  }

  /** The languages this reader paid to have this book made in, and which are being made. */
  private get paidHere(): LanguageCode[] {
    const originalId = this.originalBookId;
    const paid = this.orders
      .filter(order => order.bookId === originalId && order.status === TranslationOrderStatus.ASKED && order.paid)
      .map(order => order.language);
    return [...new Set([...paid, ...this.justPaid])];
  }

  /**
   * How the text is spelled, for an English book that can say, and which Portuguese a Portuguese one is in.
   * German has one spelling today, so nothing is said.
   */
  protected get spelling(): string | null {
    switch (this.book?.spelling) {
      case 'en-GB': return $localize`British spelling`;
      case 'en-US': return $localize`American spelling`;
      case 'mixed': return $localize`British and American spelling`;
      case 'pt-BR': return $localize`Brazilian Portuguese`;
      case 'pt-PT': return $localize`European Portuguese`;
      default: return null;
    }
  }

  /** For an original whose spelling we changed: the reader is told that the letters are not the printing's. */
  protected get spellingNote(): string | null {
    if (!this.book?.spellingUpdated) return null;
    switch (this.book.spelling) {
      case 'en-GB': return $localize`Spelling updated to modern British. No words were changed.`;
      case 'en-US': return $localize`Spelling updated to modern American. No words were changed.`;
      case 'de-1996': return $localize`Spelling updated to today's German. No words were changed.`;
      default: return null;
    }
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

  protected readonly knownPercent = KNOWN_PERCENT;

  /**
   * The work's editions in the reading language, from easiest to hardest, with the words each
   * asks of a reader: the choice and the reason for it in one list. An only edition is listed for its figure,
   * and not at all until it has one.
   */
  protected get editionRows(): EditionRow[] {
    const book = this.book;
    if (!book) return [];
    const editions = this.sameLanguageEditions;
    const counted = new Map((compareVocabulary(editions) ?? []).map(row => [row.edition.id, row]));
    if (editions.length < 2 && counted.size === 0) return [];
    return editions.map(edition => {
      const row = counted.get(edition.id);
      return {
        editionSlug: edition.editionSlug,
        kind: editionKindLabel(edition.editionType, edition.literaryRegister),
        level: edition.cefrLevel ?? '',
        sample: sampleLabel(edition),
        selected: edition.id === book.id,
        progress: this.editionProgress(edition),
        words: row ? `${row.words.toLocaleString()}${row.beyond ? '+' : ''}` : '',
        width: row?.width ?? null,
      };
    });
  }

  protected get wordsCounted(): boolean {
    return this.editionRows.some(row => row.words !== '');
  }

  protected get textFacts(): string {
    const book = this.book;
    return textFacts(book?.vocabulary ?? book?.languageVariants.find(variant => variant.id === book.id)?.vocabulary);
  }

  /** The work's editions in this book's language, in CEFR order. */
  private get sameLanguageEditions(): BookLanguageVariant[] {
    const book = this.book;
    if (!book) return [];
    return book.languageVariants
      .filter(variant => variant.language === book.language)
      .sort((a, b) => levelOrder(a.cefrLevel) - levelOrder(b.cefrLevel));
  }

  private editionLabel(edition: BookLanguageVariant): string {
    return [editionKindLabel(edition.editionType, edition.literaryRegister), edition.cefrLevel].filter(Boolean).join(' · ');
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
    const progress = Math.round(Math.max(server ?? 0, device ?? 0));
    return progress > 0 ? progress : null;
  }

  /** Companions are aligned editions in other languages; same-language editions are the Edition row. */
  private get companions(): BookLanguageVariant[] {
    const book = this.book;
    return book ? book.languageVariants.filter(variant => variant.aligned && variant.id !== book.id && variant.language !== book.language) : [];
  }

  /**
   * Solid is the pair the reader will open, outline is one tap to switch, dashed with a plus is
   * requestable: only languages on the fluent list, only on library books, and only when signed in.
   * A chip is the language's name; the edition label joins it when the language has multiple editions.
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
      name: available.filter(language => language === variant.language).length > 1
        ? `${this.languageName(variant.language)} · ${this.editionLabel(variant)}`
        : this.languageName(variant.language),
      state: variant.language === defaultPair ? 'reading' : 'available',
    }));
    if (!this.authenticated) return chips;
    const paid = this.paidHere;
    const shown = chips.map(chip => chip.code);
    for (const code of paid) {
      if (!shown.includes(code)) chips.push({code, name: this.languageName(code), state: 'paid'});
    }
    for (const code of this.askedHere) {
      if (!paid.includes(code)) chips.push({code, name: this.languageName(code), state: 'asked'});
    }
    return chips;
  }

  /**
   * "Not made yet" (W11, W12): the reader's own languages this book has no edition in and nobody here has
   * requested. A Premium member with a request left may have the edition made; everyone else says "I want
   * this", which is free and unmetered. Counts are hidden below three.
   */
  protected get notMade(): NotMadeRow[] {
    const book = this.book;
    if (!book || !this.authenticated) return [];
    const available = book.languageVariants.map(variant => variant.language);
    const asked = [...this.askedHere, ...this.paidHere];
    const canRequest = this.premium && this.quota !== null && !this.atRequestCap;
    const offer = this.editionPrice;
    // Sold for a book of any length: the backend asks the studio whether it can make the pair before it takes money.
    const price = offer?.price ?? null;
    return this.fluentLanguages
      .filter(code => code !== book.language && !available.includes(code) && !asked.includes(code))
      .map(code => {
        const want = this.editionWants?.languages.find(item => item.language === code);
        return {
          code,
          title: $localize`${this.languageName(code)}:language: translation`,
          readers: want?.readers ?? null,
          wanted: want?.wantedByMe ?? false,
          // a want is taken back with the same button, so a wanted row stays a want even with requests left
          action: canRequest && !want?.wantedByMe ? 'request' : 'want',
          // a member with a request left has it made as part of the plan; nobody is sold what they already have
          price: canRequest ? null : price,
        };
      });
  }

  /**
   * One button for the reader's own language, so nobody has to find it among the chips and rows below. Nothing
   * is shown where the only thing left is to wait (asked, paid) or to say "I want this".
   */
  protected get ownLanguageAction(): OwnLanguageAction | null {
    const book = this.book;
    if (!book || !this.authenticated) return null;
    const code = ownLanguage(this.fluentLanguages, this.interfaceLanguage, book.language);
    if (!code) return null;
    const name = this.languageName(code);
    const companion = this.companions.find(variant => variant.language === code);
    if (companion) return {label: $localize`Read with ${name}:language:`, editionSlug: companion.editionSlug, row: null};
    const row = this.notMade.find(item => item.code === code);
    if (!row) return null;
    if (row.action === 'request') return {label: $localize`Have it made in ${name}:language:`, editionSlug: null, row};
    if (row.price) return {label: $localize`Have it made in ${name}:language: · ${row.price}:price:`, editionSlug: null, row};
    return null;
  }

  protected haveOwnLanguageMade(row: NotMadeRow): void {
    if (row.action === 'request') this.openRequestSheet(row.code);
    else this.openBuySheet(row);
  }

  /** Whether any row here can be paid for, which the note under the list then says. */
  protected get offersPurchase(): boolean {
    return this.notMade.some(row => row.price !== null);
  }

  protected readersLabel(row: NotMadeRow): string | null {
    return readersLabel(row.readers);
  }

  /**
   * The ladder's floor (W11): once the shelf has this book at the lowest level it holds up at, the page says so
   * and nothing simpler can be asked for.
   */
  protected get ladderLimit(): string | null {
    const book = this.book;
    const floor = book?.adaptsTo;
    if (!book || !floor) return null;
    const levels = book.languageVariants
      .filter(variant => variant.language === book.language && variant.cefrLevel)
      .map(variant => levelRank(variant.cefrLevel));
    if (levels.length === 0 || Math.min(...levels) > levelRank(floor)) return null;
    return $localize`${floor}:level: is as simple as this book gets. Below that, too much of the original would be lost.`;
  }

  /** "I want this" on an edition row, and "✓ Wanted" tapped again takes it back. */
  protected toggleEditionWant(row: NotMadeRow): void {
    const workId = this.editionWants?.catalogWorkId;
    if (!workId || this.wantBusy) return;
    this.wantBusy = row.code;
    const call = row.wanted ? this.wantedService.withdraw(workId, row.code) : this.wantedService.want(workId, row.code);
    call.pipe(finalize(() => this.wantBusy = null)).subscribe({
      next: () => this.loadEditionWants(),
      error: error => this.alertService.open(getErrorMessage(error, $localize`Couldn’t change the want`), {appearance: 'negative'}).subscribe(),
    });
  }

  private loadEditionWants(): void {
    const workSlug = this.book?.workSlug;
    if (!this.authenticated || !workSlug) return;
    this.wantedService.editionWants(workSlug).pipe(catchError(() => of(null)), takeUntil(this.destroy$)).subscribe(wants => {
      this.editionWants = wants;
      this.cdr.detectChanges();
    });
  }

  /**
   * Alignment follows the source (G15): a companion translated from another edition of the work lines up with
   * that one, not with this text. The language exists, only the pairing is loose, so this is one quiet line for
   * the whole row (L11); a language is named only when the others do line up (L12), and then it is the one that
   * opens by default.
   */
  protected get alignmentNote(): string | null {
    const book = this.book;
    if (!book) return null;
    const companions = this.companions;
    const sameLanguageSlugs = new Set(this.sameLanguageEditions.map(variant => variant.editionSlug));
    const loose = companions.filter(({sourceEditionSlug: source}) => !!source && source !== book.editionSlug && sameLanguageSlugs.has(source));
    if (loose.length === 0) return null;
    const adapted = editionKind(book.languageVariants.find(variant => variant.id === book.id)?.editionType) === 'adapted';
    if (loose.length === companions.length) {
      return adapted
        ? $localize`Parallel text follows the original, not this adaptation.`
        : $localize`Parallel text follows another edition of this book, not this one.`;
    }
    const open = this.languageChips.find(chip => chip.state === 'reading');
    const named = loose.find(companion => companion.editionSlug === open?.editionSlug);
    if (!named) return null;
    const name = this.languageName(named.language);
    return adapted
      ? $localize`${name}:language: follows the original text, not this adaptation.`
      : $localize`${name}:language: follows another edition of this book, not this one.`;
  }

  // --- The request sheet (W13) ---

  protected openRequestSheet(language: LanguageCode | null): void {
    if (!this.authenticated) {
      void this.router.navigate(['/auth'], {queryParams: {returnUrl: `/books/${this.bookSlug}`}});
      return;
    }
    this.sheetLanguage = language;
    this.popupTemplateStateService.open(this.requestSheet, 'translation-request');
  }

  protected closeSheet(): void {
    this.popupTemplateStateService.close();
    this.sheetLanguage = null;
    this.buyLanguage = null;
  }

  // --- Paying once to have an edition made ---

  /** The price a row was shown with, kept for the sheet so the two never disagree. */
  protected buyPrice: string | null = null;

  /** A long book is not started the moment it is paid for: we look at it first, and the sheet says so. */
  protected get buyIsReviewed(): boolean {
    const offer = this.editionPrice;
    return !!offer && (this.book?.wordCount ?? 0) > offer.reviewedOverWords;
  }

  protected openBuySheet(row: NotMadeRow): void {
    if (!row.price) return;
    this.buyLanguage = row.code;
    this.buyPrice = row.price;
    this.popupTemplateStateService.open(this.buySheet, 'edition-purchase');
  }

  /** Paddle takes the money on its own page; the way back says which language was paid for. */
  protected confirmPurchase(): void {
    const language = this.buyLanguage;
    const id = this.originalBookId;
    if (!language || !id || this.buying) return;
    this.buying = true;
    this.readService.purchaseEdition(id, language).subscribe({
      next: checkoutUrl => {
        const url = new URL(checkoutUrl);
        url.searchParams.set('next', `/books/${this.bookSlug}?made=${language}`);
        window.location.href = url.toString();
      },
      error: error => {
        this.buying = false;
        logger.error('Failed to open the edition payment:', error);
        this.alertService.open(getErrorMessage(error, $localize`Couldn’t open the payment`), {appearance: 'negative'}).subscribe();
        this.cdr.detectChanges();
      },
    });
  }

  protected get atRequestCap(): boolean {
    const quota = this.quota;
    return quota !== null && quota.limit >= 0 && quota.used >= quota.limit;
  }

  /** "This uses 1 of your 2 requests left this month." (W13) */
  protected requestUseLabel(): string | null {
    const quota = this.quota;
    if (!quota || quota.limit < 0) return null;
    const left = Math.max(0, quota.limit - quota.used);
    return $localize`This uses 1 of your ${left}:left: requests left this month.`;
  }

  protected requestButtonLabel(): string {
    return this.orderLoading ? $localize`Requesting…` : $localize`Request`;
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

  protected justRemoved = false;

  protected toggleShelf(book: Book) {
    const adding = !book.onShelf;
    this.readService.changeShelf(book.id, adding ? 'ADD' : 'REMOVE').subscribe({
      next: () => {
        if (this.book !== book) return;
        book.onShelf = adding;
        this.justRemoved = !adding;
        if (!adding) timer(6000).pipe(takeUntil(this.destroy$)).subscribe(() => {
          this.justRemoved = false;
          this.cdr.markForCheck();
        });
        this.cdr.markForCheck();
      },
      error: () => this.alertService.open($localize`Could not update your books. Try again.`, {appearance: 'negative'}).subscribe(),
    });
  }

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
