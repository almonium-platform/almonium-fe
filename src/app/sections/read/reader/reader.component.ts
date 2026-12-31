import {passagePath} from '../../social/chat-embed';
import {ChatShareService} from '../../social/share/chat-share.service';
import {readerStory, Story} from '../../../games/book-games/book-games';
import {BookGamesComponent} from '../../../games/book-games/book-games.component';
import {ReadingExposures} from './visible-words';
import {EncountersService} from '../../../shared/word-history/encounters.service';
import {readWordStart} from '../../discover/discover-breakdown.service';
import {ConnectionsComponent} from '../directory/connections.component';
import {PopupTemplateStateService} from '../../../shared/modals/popup-template/popup-template-state.service';
import {RightsReportComponent} from '../rights/rights-report.component';
import {sourceLibraryName} from '../catalog/catalog.model';
import {ReaderAppearanceComponent} from './appearance/reader-appearance.component';
import {ReaderAppearanceService} from './appearance/reader-appearance.service';
import {logger} from "../../../shared/logger";
import {AfterViewChecked, AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, computed, DOCUMENT, effect, ElementRef, HostListener, NgZone, OnDestroy, OnInit, TemplateRef, ViewChild, inject} from '@angular/core';
import {ReadService} from '../read.service';
import {CommonModule} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {EMPTY, finalize, forkJoin, map, Observable, of, shareReplay, Subject, Subscription} from 'rxjs';
import {getErrorMessage, httpStatus, isUnavailableInCountry} from '../../../shared/http-error';
import {catchError, debounceTime, distinctUntilChanged, takeUntil, throttleTime} from 'rxjs/operators';
import {SharedLucideIconsModule} from "../../../shared/shared-lucide-icons.module";
import {ButtonComponent} from "../../../shared/button/button.component";
import {TuiDataListDropdownManager} from "@taiga-ui/kit/directives";
import {ActivatedRoute, Router, RouterLink} from "@angular/router";
import {Book, BookLanguageVariant, BookSample} from "../book.model";
import {TuiActiveZone} from "@taiga-ui/cdk/directives";
import {ParallelFormatPipe, primaryColumnShare} from "./parallel-format.pipe";
import {LoadingIndicatorComponent} from "../../../shared/loading-indicator/loading-indicator.component";
import {ParallelTranslationComponent} from "../parallel-translation/parallel-translation.component";
import {ParallelSettingsComponent} from "../../../parallel-settings/parallel-settings.component";
import {DEFAULT_PARALLEL_MODE, ParallelMode, SIDE_BY_SIDE_MIN_WIDTH, parallelModeLabel} from '../parallel-mode.type';
import {CompanionRow} from '../../../parallel-settings/parallel-settings.component';
import {isReducedMotion} from '../../../services/motion-preference';
import {ParallelModeService} from "../parallel-mode.service";
import {TuiDataList, TuiOptGroup, TuiSliderComponent} from "@taiga-ui/core/components";
import {TuiDropdownDirective} from "@taiga-ui/core/portals";
import {ReaderDomService} from './reader-dom.service';
import {ReaderProgressTracker} from './reader-progress-tracker.service';
import {LearningActivityService} from '../../../services/learning-activity.service';
import {LanguageCode} from '../../../models/language.enum';
import {ReaderPosition} from './reader-position.model';
import {isUuid} from '../../../shared/runtime-validation';
import {PassageTranslationService} from '../../../services/passage-translation.service';
import {UserInfoService} from '../../../services/user-info.service';
import {ProfileSettingsService} from '../../settings/profile/profile-settings.service';
import {LanguageNameService} from '../../../services/language-name.service';
import {ownLanguage} from '../own-language';
import {ReturnPathService} from '../../../services/return-path.service';
import {CardService} from '../../../services/card.service';
import {BookHtmlPipe} from './book-html.pipe';
import {ContextMark} from '../../../shared/context-preview';
import {sentenceAround, wordContext} from '../word-card/word-context';
import {WordCardComponent} from '../word-card/word-card.component';
import {CEFRLevel} from '../../../models/userinfo.model';
import {BookChapter} from '../book-chapter.model';
import {ChapterGroup, ChapterPlace, chapterPlace, groupChapters, groupTitle, partLabel, placeTitle} from '../chapter-outline';
import {BookSource} from '../book-source';
import {ChapterWord, wordExcerpt} from '../chapter-vocabulary.model';
import {ParagraphOriginal} from './paragraph-original';
import {LevelPlace, levelPlace, levelScrollTop, readingLevels} from './reading-level';
import {BookWordsComponent} from '../../review/book-words.component';
import {ChapterVocabularyComponent} from './chapter-vocabulary.component';
import {CertificateMomentComponent} from '../certificate/certificate-moment.component';
import {RestAskComponent} from '../rest-ask/rest-ask.component';
import {CharacterBrief} from './character-cast';
import {ChapterPage, bookPercentage, placeForPercentage, splitBookChapters, storyStart} from './chapter-split';
import {clearPassageHighlight, findPassage, highlightPassage, readPassage} from './passage-search';
import {abbreviationsAround} from './abbreviation-around';
import {DiscoverService} from '../../discover/discover.service';
import {PageSeoService} from '../../../shared/seo/page-seo.service';
import {UnavailableInCountryComponent} from '../unavailable/unavailable-in-country.component';

function wordAtPoint(x: number, y: number, target: Element, language: string) {
  const caret = document.caretPositionFromPoint?.(x, y);
  const legacy = caret ? null : document.caretRangeFromPoint?.(x, y);
  const node = caret?.offsetNode ?? legacy?.startContainer;
  const offset = caret?.offset ?? legacy?.startOffset;
  if (!(node instanceof Text) || offset === undefined || !target.contains(node)) return;
  const words = new Intl.Segmenter(language || undefined, {granularity: 'word'}).segment(node.data);
  for (const index of [offset, offset - 1]) {
    if (index < 0) continue;
    const word = words.containing(index);
    if (!word?.isWordLike) continue;
    const range = document.createRange();
    range.setStart(node, word.index);
    range.setEnd(node, word.index + word.segment.length);
    if (Array.from(range.getClientRects()).some(rect => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom)) {
      return {word: word.segment, range, wider: abbreviationsAround(node.data, word.index, word.index + word.segment.length)};
    }
  }
  return undefined;
}

/** Below this width the contents list is a sheet over the text rather than a rail beside it. */
const CONTENTS_RAIL_MIN_WIDTH = 1281;
/** Below this width the mode picker and the companion menu are one sheet (L7). */
const PHONE_MAX_WIDTH = 600;

/** What the right rail shows: nothing, the chapter's words, or one word's card. */
type RailView = 'none' | 'words' | 'card';

/** An open reader note (J12): the phrase it explains, the note, and the word the phrase can be looked up as. */
interface GlossNote {
  quote: string;
  body: string;
  headword: string | null;
  character: boolean;
}

interface WordCardRequest {
  wordStart?: number;
  saveSense?: string;
  senseId?: string;
  language?: LanguageCode;
  entry: string;
  context: string;
  highlight: string;
  /** Every piece of a tapped expression other words come between, as places in `context`. */
  marks?: ContextMark[];
  autoSave: boolean;
}

/**
 * The reader is the chapter page (J): one page per chapter with the header at the top, the text,
 * the chapter's words at the end and the next chapter after that. A guest and a member get the
 * same page; signing in adds saving, synced progress and the "Saved" marks, never a different reader.
 */
@Component({
  selector: 'app-reader',
  standalone: true,
  imports: [
    BookGamesComponent,
    ConnectionsComponent,
    RightsReportComponent,
    CommonModule,
    FormsModule,
    RouterLink,
    SharedLucideIconsModule,
    ButtonComponent,
    TuiSliderComponent,
    TuiActiveZone,
    ParallelFormatPipe,
    LoadingIndicatorComponent,
    ParallelTranslationComponent,
    TuiDataListDropdownManager,
    ParallelSettingsComponent,
    TuiDropdownDirective,
    TuiOptGroup,
    TuiDataList,
    BookHtmlPipe,
    WordCardComponent,
    BookWordsComponent,
    ChapterVocabularyComponent,
    CertificateMomentComponent,
    RestAskComponent,
    UnavailableInCountryComponent,
    ReaderAppearanceComponent,
  ],
  templateUrl: './reader.component.html',
  styleUrls: ['./reader.component.less', './reader-chapter.less', './reader-text.less', './reader-bar.less'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ReaderDomService, ReaderProgressTracker],
})
export class ReaderComponent implements OnInit, AfterViewInit, OnDestroy, AfterViewChecked {
  private readonly chatShare = inject(ChatShareService);
  private cdRef = inject(ChangeDetectorRef);
  private readService = inject(ReadService);
  private readonly encounters = inject(EncountersService);
  private cardService = inject(CardService);
  private discover = inject(DiscoverService);
  private passageTranslation = inject(PassageTranslationService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private ngZone = inject(NgZone);
  private parallelModeService = inject(ParallelModeService);
  private readerDom = inject(ReaderDomService);
  private progressTracker = inject(ReaderProgressTracker);
  private learningActivity = inject(LearningActivityService);
  private userInfoService = inject(UserInfoService);
  private profileSettings = inject(ProfileSettingsService);
  private languageNames = inject(LanguageNameService);
  private returnPath = inject(ReturnPathService);
  private seo = inject(PageSeoService);
  private document = inject(DOCUMENT);
  protected readonly appearance = inject(ReaderAppearanceService);
  /** The page's own theme for a menu that opens outside the reader; none when the reader wears the app's. */
  protected readonly menuTheme = computed(() => {
    const theme = this.appearance.appearance().theme;
    return theme === 'auto' ? null : theme;
  });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // The appearance (G25) reaches the page as an attribute and four custom properties on the host; the styles
    // do the rest. An effect writes them, not host bindings: those belong to the parent view, which a tap inside
    // this OnPush component does not refresh, so the page would lag a beat behind the panel.
    effect(() => {
      const element = this.host.nativeElement;
      const theme = this.appearance.appearance().theme;
      // Auto leaves the reader in the app's theme, so it sets nothing; the others repaint the reader only (G27).
      if (theme === 'auto') element.removeAttribute('data-reader-theme');
      else element.setAttribute('data-reader-theme', theme);
      element.style.setProperty('--reader-size', `${this.appearance.sizePx()}px`);
      element.style.setProperty('--reader-leading', String(this.appearance.lineHeight()));
      element.style.setProperty('--reader-measure', `${this.appearance.widthPx()}px`);
      element.style.setProperty('--reader-face', this.appearance.fontFamily());
    });
  }

  // --- Element References ---
  @ViewChild('readerContentWrapper') readerContentWrapperRef!: ElementRef<HTMLDivElement>;
  @ViewChild('readerContent') readerContentRef!: ElementRef<HTMLDivElement>;
  @ViewChild('paginationControls') paginationControlsRef!: ElementRef<HTMLDivElement>;
  @ViewChild('settingsPanel', {read: ElementRef}) private settingsPanel?: ElementRef<HTMLElement>;
  @ViewChild('companionButton', {read: ElementRef}) private companionButton?: ElementRef<HTMLElement>;
  /** Where the picker sits: its right edge over the companion button's (L10). */
  protected settingsPanelRight: number | null = null;
  @ViewChild('contentsSheet', {read: ElementRef}) private contentsSheet?: ElementRef<HTMLElement>;
  @ViewChild('contentsToggle', {read: ElementRef}) private contentsToggle?: ElementRef<HTMLElement>;
  @ViewChild('glossNote') private glossNoteRef?: ElementRef<HTMLElement>;
  @ViewChild('selectionPill') private selectionPillRef?: ElementRef<HTMLElement>;
  @ViewChild('appearancePanel', {read: ElementRef}) private appearancePanel?: ElementRef<HTMLElement>;
  @ViewChild('appearanceToggle', {read: ElementRef}) private appearanceToggle?: ElementRef<HTMLElement>;

  // --- The book and its chapters ---
  /** The base edition split into chapter pages, in reading order. */
  protected chapters: ChapterPage[] = [];
  /** The pages under the author's chapters; a chapter the Studio cut by size holds several. */
  protected chapterGroups: ChapterGroup<ChapterPage>[] = [];
  /** Chapters in parts the reader opened or closed in the contents, by number. */
  private readonly toggledChapters = new Map<number, boolean>();
  /** The companion edition's pages by chapter key, while a parallel text is loaded. */
  private companionChapters = new Map<number, ChapterPage>();
  /** The primary column's share of Side by side in percent, set once per loaded pair (L9). */
  protected primaryColumnShare = 50;
  /** Processor chapter information by sequence; optional, its absence never blocks reading. */
  protected chapterMetadata: Record<number, BookChapter> = {};
  /** The chapter key from the route; resolved against the split once the text is known. */
  protected currentKey = 0;
  protected currentIndex = -1;
  protected gameStory?: Story;

  private includeCurrentScene = false;

  protected openGames(dialog: HTMLDialogElement, includeCurrent = false): void {
    this.includeCurrentScene = includeCurrent;
    this.refreshGames();
    dialog.showModal();
  }

  private refreshGames(): void {
    const through = this.bookFinished || this.serverPercentage === 100
      ? this.chapters.length
      : this.currentIndex + (this.includeCurrentScene ? 1 : 0);
    const read = new Set(this.chapters.slice(0, through));
    this.gameStory = readerStory(this.bookTitle, this.castGroups.flatMap(group => group.people),
      this.chapterGroups.filter(group => !group.parts[0].front),
      page => read.has(page), page => this.metadataFor(page.key)?.descriptions[0], page => page.html);
  }
  protected bookHtmlContent = '';
  protected activeGloss: GlossNote | null = null;
  /** The marked phrase whose note is open; the note is placed against it. */
  private glossMark: HTMLElement | null = null;
  /** The pieces of the expression whose card is open, lit in the page while it is. */
  private litExpression: HTMLElement[] = [];
  private baseBookHtmlContent = '';

  protected isLoading = true;
  protected isLoadingParallel = false;
  protected errorMessage: string | null = null;
  /** The book answered 451: still under copyright in the reader's country. A page state, not an error. */
  protected unavailable = false;
  /** A companion that could not be loaded is said above the base text, which stays readable. */
  protected parallelError: string | null = null;
  protected missingChapter = false;
  protected bookId: string | null = null;
  protected bookSlug: string | null = null;
  private privateBookId: string | null = null;
  /** The open book, whichever kind it is; null until one is. */
  protected source: BookSource | null = null;
  private bookKey = '';
  protected bookTitle = '';
  protected bookAuthor = '';
  protected bookLevel: CEFRLevel | null = null;
  /** Set for a text added as it arrived and not checked since: where it came from and when (W22). */
  private unchecked: {from: string | null; at: string | null} | null = null;
  @ViewChild('rightsSheet', {static: true}) private rightsSheet!: TemplateRef<unknown>;
  private readonly popupTemplateStateService = inject(PopupTemplateStateService);

  /**
   * The one grey line above the first paragraph of chapter one, and nowhere else: "This text came from Project
   * Gutenberg today and nobody has checked it yet." "Today" is the date from the next day on.
   */
  protected get uncheckedLine(): string | null {
    const unchecked = this.unchecked;
    if (!unchecked || this.currentIndex !== 0) return null;
    if (!unchecked.from || !unchecked.at) return $localize`Nobody has checked this text yet.`;
    const library = sourceLibraryName(unchecked.from);
    const arrived = new Date(unchecked.at);
    if (arrived.toDateString() === new Date().toDateString()) {
      return $localize`This text came from ${library}:library: today and nobody has checked it yet.`;
    }
    const day = new Intl.DateTimeFormat($localize.locale, {day: 'numeric', month: 'long'}).format(arrived);
    return $localize`This text came from ${library}:library: on ${day}:date: and nobody has checked it yet.`;
  }

  protected openProblemReport(): void {
    this.popupTemplateStateService.open(this.rightsSheet, 'rights-report');
  }

  protected closeProblemReport(): void {
    this.popupTemplateStateService.close();
  }
  protected signedIn = false;
  /** The end of the last chapter has been reached by a member: the certificate arrives under the final paragraph (K3). */
  protected bookFinished = false;
  /** Only the first chapter of this level is here: its end asks for the rest instead of closing the book. */
  protected sample: BookSample | null = null;
  /** A guest asked for the rest, signed up, and is back: the ask is made for them. */
  protected askForRest = false;

  // --- Native Scroll State ---
  protected currentScrollPercentage = 0;
  private isScrollingProgrammatically = false;

  // --- RxJS Subjects and Subscriptions ---
  private resizeSubject = new Subject<void>();
  private sliderValueSubject = new Subject<number>();
  private destroy$ = new Subject<void>();
  private scrollEvent$ = new Subject<Event>();

  // --- Constants ---
  private readonly RESIZE_DEBOUNCE_TIME = 300;
  private readonly SLIDER_DEBOUNCE_TIME = 50;
  private readonly SCROLL_UPDATE_THROTTLE_TIME = 100;
  private readonly SCROLL_STEP_PX = 50;

  // --- Touch Scrolling State ---
  private isTouching = false;

  // --- Press and Hold Scrolling State ---
  private scrollIntervalId: ReturnType<typeof setInterval> | null = null;
  private scrollHoldTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private isHoldingForScroll = false;
  private readonly SCROLL_HOLD_DELAY = 350;
  private readonly SCROLL_INTERVAL_DELAY = 50;

  // --- Parallel Text ---
  protected levels: BookLanguageVariant[] = [];
  protected levelMessage = '';
  private levelRequest?: Subscription;
  protected levelBusy = false;
  private levelTarget?: {slug: string; key: number; place: LevelPlace; book: Book; pages: ChapterPage[];
    chapters: BookChapter[]; parallel: string | null};
  private readonly levelPages = new Map<string, Observable<ChapterPage[]>>();
  private readonly paragraphOriginal = new ParagraphOriginal();
  protected parallelVersions: BookLanguageVariant[] = [];
  /** The reader's own language, when this book has no edition in it: the bar then leads to where one is made. */
  protected missingOwnLanguage: LanguageCode | null = null;
  protected primaryEdition: BookLanguageVariant | undefined;
  protected includeOtherEditionTranslations = true;
  protected isParallelViewActive = false;
  /** Two columns need the window (L2); below it Side by side reads as On demand until it widens. */
  protected sideAvailable = window.innerWidth >= SIDE_BY_SIDE_MIN_WIDTH;
  /** Faint underlines pairing the sentences in Side by side (L8): an account preference; a guest's lasts the visit. */
  protected showPairs = false;

  protected isAtScrollTop = true;
  protected isAtScrollBottom = false;

  protected currentParallelMode: ParallelMode = DEFAULT_PARALLEL_MODE;
  protected fluentLangCode: string | null = null;
  protected companionSlug: string | null = null;
  protected targetLangCode: string | null = null;

  // --- The rails (J4, J5) ---
  protected contentsOpen = false;
  protected showingCast = false;
  protected castGroups: {title: string; people: CharacterBrief[]}[] = [];
  @ViewChild('castTab') private castTab?: ElementRef<HTMLButtonElement>;
  protected railView: RailView = 'none';
  /** The card was opened from the word list, so the rail offers a way back to it. */
  protected railFromWords = false;
  protected wordCard: WordCardRequest | null = null;
  private exposures?: ReadingExposures;
  /** Entries this reader already keeps, lower-cased: the "Saved" marks in the word lists. */
  protected saveRevision = 0;
  protected savedEntries = new Set<string>();
  /** The current chapter's vocabulary status; `unavailable` removes the Words toggle from the bar. */
  private vocabularyStatus: string | null = null;
  private vocabularyStatusSubscription: Subscription | null = null;
  /** The mode picker (L5) floats above the bottom bar, where its effect is visible behind it. */
  protected parallelSettingsOpen = false;
  /** The Aa panel (G25): a popover above its button, a sheet on a phone. It never dims the page it restyles. */
  protected appearanceOpen = false;
  protected selectionResult = '';
  protected selectionError = '';
  protected translatingSelection = false;
  private translationRequest?: Subscription;
  protected selectedLookupText = '';
  private selectedLookupContext = '';
  protected selectedPassagePath: string | null = null;
  private selectedLookupLanguage?: LanguageCode;
  /** The stretch of text the pill (N7) is placed against. */
  private selectedLookupRange: Range | null = null;
  /** A word named in the URL (the auth sheet returning to it) opens its card once the book is known. */
  private pendingWord: WordCardRequest | null = null;
  /**
   * A sentence named in the URL (`?passage=`, a book example in Discover): the chapter opens on it and tints it.
   * That is a look, not reading, so while this is set the reader's place is neither kept on this device nor sent
   * to the server. It lasts until the reader turns the page themselves: with the arrows or the slider, by going to
   * another chapter, or by scrolling a whole page away from where the look opened.
   */
  private passageLook: string | null = null;
  /** Where the look opened the page, to tell reading on from looking around the sentence. */
  private passageLookTop = 0;
  /** The sentence found; it is measured from, because the text above it still grows when the page's fonts arrive. */
  private passageLookRange: Range | null = null;

  // --- Where to open ---
  /** The place kept on this device, applied once to the chapter it names. */
  private initialPosition: ReaderPosition | null = null;
  /** How far into the chapter to open, from server progress or a chapter jump. */
  private pendingWithin: number | null = null;
  private initialScrollApplied = false;
  /** `/reader/{slug}` without a local place: the server's percentage picks the chapter, once. */
  private resumeRequested = false;
  private serverPercentage: number | null = null;
  private trackProgress = false;
  private isDestroyed = false;
  private baseLoadSubscription: Subscription | null = null;
  private bookDetailsSubscription: Subscription | null = null;
  private scrollFlagTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private companionNavigationDropdown: TuiDropdownDirective | null = null;

  // --- Lifecycle Hooks ---

  ngOnInit(): void {
    this.signedIn = this.userInfoService.currentUserInfo !== null;
    this.showPairs = this.userInfoService.currentUserInfo?.uiPreferences.reader.showPairs ?? false;
    this.appearance.adoptAccountChoice();
    this.contentsOpen = !this.isNarrow;
    this.setupResizeListener();
    this.setupSliderListener();
    this.setupScrollListener();
    this.parallelModeService.mode$
      .pipe(takeUntil(this.destroy$))
      .subscribe(mode => {
        if (this.currentParallelMode !== mode) {
          logger.debug('Reader received new parallel mode:', mode);
          if (this.isParallelViewActive && this.fluentLangCode) this.updateScrollState();
          this.currentParallelMode = mode;
          this.cdRef.markForCheck();
        }
      });

    this.route.paramMap.pipe(takeUntil(this.destroy$)).subscribe(params => {
      const privateId = params.get('id');
      const slug = params.get('slug');
      const sequence = params.get('sequence') ?? '';
      const key = /^\d{1,4}$/.test(sequence) ? Number(sequence) : NaN;
      const sameBook = privateId ? this.privateBookId === privateId : this.bookSlug === slug && this.bookSlug !== null;
      if (sameBook) {
        this.levelRequest?.unsubscribe();
        this.levelBusy = false;
        this.levelMessage = '';
        // Only the chapter changed: the book stays loaded and the page turns.
        this.endPassageLook();
        this.currentKey = key;
        // A page turned by the reader is not the front door, whatever this visit began with.
        this.resumeRequested &&= this.route.snapshot.queryParamMap.get('resume') === '1';
        this.pendingWithin ??= 0;
        this.applyChapter();
        return;
      }
      this.resetForBook();
      const query = this.route.snapshot.queryParamMap;
      this.resumeRequested = query.get('resume') === '1';
      this.readPendingWord();
      this.passageLook = readPassage(query.get('passage'));
      this.currentKey = key;
      if (Number.isNaN(key)) this.handleError($localize`Invalid chapter reference.`);
      else if (privateId) this.openPrivateBook(privateId);
      else if (slug && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) this.openPublicBook(slug);
      else this.handleError($localize`Invalid book reference.`);
    });
  }

  private readPendingWord(): void {
    const query = this.route.snapshot.queryParamMap;
    const word = query.get('word')?.trim() ?? '';
    if (!word || word.length > 80) return;
    const senseId = query.get('senseId');
    this.pendingWord = {
      entry: word,
      senseId: senseId && isUuid(senseId) ? senseId : undefined,
      language: Object.values(LanguageCode).find(language => language === query.get('wordLanguage')),
      context: (query.get('context') ?? '').slice(0, 500),
      wordStart: readWordStart(query.get('wordStart'), (query.get('context') ?? '').slice(0, 500), word),
      highlight: (query.get('wordForm') ?? '').slice(0, 500),
      saveSense: query.get('saveSense') ?? undefined,
      autoSave: query.get('save') === '1' && this.signedIn,
    };
  }

  private resetForBook(): void {
    if (this.initialScrollApplied) {
      this.updateScrollState();
      this.saveProgressOnExit(false);
    }
    this.exposures?.stop();
    this.exposures = undefined;
    this.endPassageLook();
    this.clearScrollHoldTimers();
    this.clearScheduledWork();
    this.baseLoadSubscription?.unsubscribe();
    this.bookDetailsSubscription?.unsubscribe();
    this.parallelLoadSubscription?.unsubscribe();
    this.vocabularyStatusSubscription?.unsubscribe();
    this.currentScrollPercentage = 0;
    this.companionSlug = null;
    this.fluentLangCode = null;
    this.isParallelViewActive = false;
    this.chapterMetadata = {};
    this.chapters = [];
    this.chapterGroups = [];
    this.toggledChapters.clear();
    this.companionChapters.clear();
    this.currentIndex = -1;
    this.initialPosition = null;
    this.pendingWithin = null;
    this.serverPercentage = null;
    this.initialScrollApplied = false;
    this.isLoading = true;
    this.missingChapter = false;
    this.errorMessage = null;
    this.unavailable = false;
    this.parallelError = null;
    this.levelRequest?.unsubscribe();
    this.levelMessage = '';
    this.levelBusy = false;
    this.levels = [];
    this.parallelVersions = [];
    this.missingOwnLanguage = null;
    this.primaryEdition = undefined;
    this.includeOtherEditionTranslations = true;
    this.resetTranslation();
    this.selectedLookupText = '';
    this.selectedLookupContext = '';
    this.wordCard = null;
    this.railView = 'none';
    this.railFromWords = false;
    this.savedEntries = new Set();
    this.vocabularyStatus = null;
    this.parallelSettingsOpen = false;
    this.bookTitle = '';
    this.bookAuthor = '';
    this.bookLevel = null;
    this.unchecked = null;
    this.bookSlug = null;
    this.privateBookId = null;
    this.source = null;
    this.bookId = null;
    this.trackProgress = false;
    this.bookFinished = false;
    this.sample = null;
    this.askForRest = false;
    this.cdRef.markForCheck();
  }

  private openPublicBook(slug: string): void {
    this.bookSlug = slug;
    this.privateBookId = null;
    this.bookKey = `public:${slug}`;
    this.source = {slug};
    const ready = this.levelTarget?.slug === slug && this.levelTarget.key === this.currentKey ? this.levelTarget : undefined;
    if (!ready) {
      this.levelPages.clear();
      this.loadChapters(this.source);
    }
    (ready ? of(ready.book) : this.readService.getPublicBook(slug)).pipe(takeUntil(this.destroy$)).subscribe({
      next: book => {
        if (this.bookSlug !== slug) return;
        this.bookId = book.id;
        this.targetLangCode = book.language;
        this.bookTitle = book.title;
        this.bookAuthor = book.author;
        this.bookLevel = book.cefrLevel;
        this.sample = book.sample ?? null;
        this.askForRest = this.signedIn && this.route.snapshot.queryParamMap.get('rest') === '1';
        this.unchecked = book.levelProvisional ? {from: book.arrivedFrom ?? null, at: book.arrivedAt ?? null} : null;
        this.primaryEdition = book.languageVariants.find(variant => variant.id === book.id);
        this.levels = readingLevels(book.languageVariants, book.id);
        this.parallelVersions = book.languageVariants.filter(variant => variant.aligned && variant.id !== book.id && variant.language !== book.language);
        this.missingOwnLanguage = this.ownLanguageMissingFrom(book);
        this.trackProgress = this.signedIn;
        this.startCountingReadingTime(book.language);
        this.initialPosition = this.progressTracker.startBook(this.bookKey, this.trackProgress ? {bookId: book.id} : null);
        if (this.trackProgress) {
          this.fetchBookData(book.id);
          this.loadSavedEntries(book.language);
        }
        const requested = this.route.snapshot.queryParamMap.get('parallel');
        const companion = this.parallelVersions.find(variant => variant.editionSlug === requested);
        if (ready) {
          this.chapters = ready.pages;
          this.chapterMetadata = Object.fromEntries(ready.chapters.map(chapter => [chapter.sequence, chapter]));
          this.groupPages();
          if (companion && ready.parallel) {
            this.fluentLangCode = companion.language;
            this.companionSlug = companion.editionSlug;
            this.setCompanionChapters(ready.parallel);
            this.isParallelViewActive = true;
          }
          this.isLoading = false;
          this.applyChapter();
        } else {
          this.loadBookHtml(slug, true);
          if (companion) this.selectOption(companion.editionSlug);
        }
        this.openPendingWord();
      },
      error: error => isUnavailableInCountry(error)
        ? this.showUnavailable()
        : this.handleError(getErrorMessage(error, $localize`Could not load book details.`)),
    });
  }

  private loadChapters(source: BookSource): void {
    this.readService.getChapters(source).pipe(takeUntil(this.destroy$)).subscribe({
      next: chapters => {
        if (this.source !== source) return;
        this.chapterMetadata = Object.fromEntries(chapters.map(chapter => [chapter.sequence, chapter]));
        this.groupPages();
        if (this.gameStory) this.refreshGames();
        this.describePage();
        this.cdRef.markForCheck();
      },
      // Enrichment is optional: its failure must never prevent reading or navigation.
      error: () => logger.warn('Chapter information is unavailable; keeping text navigation.'),
    });
  }

  private openPrivateBook(id: string): void {
    if (!isUuid(id)) {
      this.handleError($localize`Invalid private book ID.`);
      return;
    }
    this.privateBookId = id;
    this.bookSlug = null;
    this.bookId = id;
    this.bookKey = `private:${id}`;
    this.trackProgress = true;
    this.source = {importId: id};
    this.loadChapters(this.source);
    this.readService.getBookImport(id).pipe(takeUntil(this.destroy$)).subscribe({
      next: book => {
        if (this.privateBookId !== id) return;
        // A ready private book always has a detected language; only a stale link could reach here without one.
        if (book.language) {
          this.targetLangCode = book.language;
          this.startCountingReadingTime(book.language);
          this.loadSavedEntries(book.language);
        }
        this.bookTitle = book.title;
        this.bookAuthor = book.author;
        this.serverPercentage = book.readingPercentage;
        this.initialPosition = this.progressTracker.startBook(this.bookKey, {importId: id});
        this.loadBookHtml(id, true);
        this.openPendingWord();
      },
      error: error => this.handleError(getErrorMessage(error, $localize`Could not load private book.`)),
    });
  }

  private loadSavedEntries(language: LanguageCode): void {
    this.cardService.getCardsInLanguage(language).pipe(takeUntil(this.destroy$)).subscribe({
      next: cards => {
        if (language !== this.targetLangCode) return;
        this.savedEntries = new Set(cards.map(card => card.entry.trim().toLowerCase()));
        this.observeVisibleWords();
        this.cdRef.markForCheck();
      },
      error: () => logger.warn('Saved words are unavailable; the lists show none as saved.'),
    });
  }

  /** The auth sheet came back to this word: open its card, and drop the ask from the address. */
  private openPendingWord(): void {
    const pending = this.pendingWord;
    if (!pending) return;
    this.pendingWord = null;
    this.showWordCard(pending, false);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {word: null, wordStart: null, wordForm: null, context: null, save: null, saveSense: null, senseId: null, wordLanguage: null},
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  @HostListener('window:beforeunload')
  unloadNotification(): void {
    this.updateScrollState();
    this.saveProgressOnExit(true);
  }

  /** Leaving in the middle of a look at a passage sends nothing: the tracker holds no place of this visit to send. */
  private saveProgressOnExit(useBeacon: boolean): void {
    if (this.passageLook === null) this.progressTracker.saveOnExit(useBeacon);
  }

  /** The look is over once the reader turns the page themselves: the tint goes and the place is kept again from here. */
  private endPassageLook(): void {
    if (this.passageLook === null) return;
    this.passageLook = null;
    this.passageLookRange = null;
    clearPassageHighlight();
  }

  /** How far down the page the sentence stands, or how far the page is scrolled when the chapter does not hold it. */
  private lookOffset(wrapper: HTMLElement): number {
    return this.passageLookRange
      ? wrapper.getBoundingClientRect().top - this.passageLookRange.getBoundingClientRect().top
      : wrapper.scrollTop;
  }

  // --- Chapter pages ---

  protected get currentChapter(): ChapterPage | null {
    return this.chapters[this.currentIndex] ?? null;
  }

  /** The text and the chapter information arrive in either order; the parts are known once both have. */
  private groupPages(): void {
    this.chapterGroups = groupChapters(this.chapters, chapter => this.chapterMetadata[chapter.key]?.part);
  }

  protected get currentPlace(): ChapterPlace<ChapterPage> | null {
    return chapterPlace(this.chapterGroups, chapter => chapter.key === this.currentKey);
  }

  protected isOpen(group: ChapterGroup<ChapterPage>): boolean {
    return this.toggledChapters.get(group.number)
      ?? (this.chapterGroups.length === 1 || group.parts.some(chapter => chapter.key === this.currentKey));
  }

  protected toggleParts(group: ChapterGroup<ChapterPage>): void {
    this.toggledChapters.set(group.number, !this.isOpen(group));
  }

  protected readonly groupTitle = groupTitle;
  protected readonly partLabel = partLabel;

  protected get currentMetadata(): BookChapter | null {
    return this.chapterMetadata[this.currentKey] ?? null;
  }

  protected get chapterList(): BookChapter[] {
    return Object.values(this.chapterMetadata).sort((a, b) => a.sequence - b.sequence);
  }

  protected get previousChapter(): ChapterPage | null { return this.chapters[this.currentIndex - 1] ?? null; }
  protected get nextChapter(): ChapterPage | null { return this.chapters[this.currentIndex + 1] ?? null; }

  protected metadataFor(key: number): BookChapter | null { return this.chapterMetadata[key] ?? null; }
  /** The chapter's title, and the part after it when the page is not where the chapter starts. */
  protected displayTitle(chapter: ChapterPage): string {
    const place = chapterPlace(this.chapterGroups, page => page.key === chapter.key);
    return place ? placeTitle(place) : chapter.title;
  }

  private ownLanguageMissingFrom(book: {language: LanguageCode; languageVariants: BookLanguageVariant[]}): LanguageCode | null {
    const user = this.userInfoService.currentUserInfo;
    if (!user) return null;
    const code = ownLanguage(user.fluentLangs, user.uiLang, book.language);
    return code && !book.languageVariants.some(variant => variant.language === code) ? code : null;
  }

  protected get missingOwnLanguageName(): string {
    return this.missingOwnLanguage ? this.languageNames.getLanguageName(this.missingOwnLanguage) : '';
  }

  protected get bookLink(): string[] {
    return this.privateBookId ? ['/my-books', this.privateBookId] : ['/books', this.bookSlug ?? ''];
  }

  protected chapterLink(key: number): string[] {
    return this.privateBookId ? ['/reader', 'private', this.privateBookId, String(key)] : ['/books', this.bookSlug ?? '', String(key)];
  }

  /** The companion travels with the page; the one-time marks (resume, a returned word) do not. */
  protected get chapterQuery(): Record<string, string> {
    return this.companionSlug ? {parallel: this.companionSlug} : {};
  }

  /** "10 of 10 · the end": the rule above the certificate. */
  protected get endLine(): string {
    const count = this.chapterGroups.length;
    return $localize`${count}:current: of ${count}:total: · the end`;
  }

  protected get wordsAvailable(): boolean {
    return this.source !== null && this.vocabularyStatus !== 'unavailable';
  }

  protected get isNarrow(): boolean {
    return window.innerWidth < CONTENTS_RAIL_MIN_WIDTH;
  }

  /** Turns the page: the same route with another chapter, so the book stays loaded. */
  protected goToChapter(key: number): void {
    void this.router.navigate(this.chapterLink(key), {queryParams: this.chapterQuery});
  }

  /** Shows the chapter named by the route once the split is known; a missing one is said, not guessed. */
  private applyChapter(): void {
    if (this.chapters.length === 0) return;
    this.gameStory = undefined;
    this.currentIndex = this.chapters.findIndex(chapter => chapter.key === this.currentKey);
    if (this.resumeRequested) {
      // The front door cannot know how this book is numbered or whether prefaces open it.
      const start = storyStart(this.chapters);
      if (start.key !== this.currentKey) {
        void this.router.navigate(this.chapterLink(start.key), {queryParams: {...this.chapterQuery, resume: 1}, replaceUrl: true});
        return;
      }
    }
    if (this.currentIndex < 0) {
      this.missingChapter = true;
      this.bookHtmlContent = '';
      this.cdRef.markForCheck();
      return;
    }
    this.missingChapter = false;
    this.errorMessage = null;
    const page = this.isParallelViewActive ? this.companionChapters.get(this.currentKey) : null;
    const activePage = page ?? this.chapters[this.currentIndex];
    this.bookHtmlContent = activePage.html;
    const cast = activePage.cast ?? [];
    this.castGroups = [
      {title: $localize`In this chapter`, people: cast.filter(person => person.mentioned)},
      {title: $localize`Met earlier`, people: cast.filter(person => !person.mentioned)},
    ].filter(group => group.people.length);
    if (!cast.length) this.showingCast = false;
    this.closeGloss(false);
    this.exposures?.stop();
    this.initialScrollApplied = false;
    this.watchVocabularyStatus();
    this.describePage();
    this.tryResumeFromServer();
    this.cdRef.markForCheck();
  }

  private watchVocabularyStatus(): void {
    this.vocabularyStatusSubscription?.unsubscribe();
    this.vocabularyStatus = null;
    if (!this.source) return;
    this.vocabularyStatusSubscription = this.readService.getChapterVocabulary(this.source, this.currentKey)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: vocabulary => {
          this.vocabularyStatus = vocabulary.status;
          this.cdRef.markForCheck();
        },
        error: () => logger.warn('Chapter vocabulary is unavailable for the bar.'),
      });
  }

  /** A signed-in reader arriving without a local place lands on the chapter their server progress names. */
  private tryResumeFromServer(): void {
    if (!this.resumeRequested || this.serverPercentage === null || this.chapters.length === 0) return;
    this.resumeRequested = false;
    // Nothing read yet: the front door has already opened the story.
    if (this.serverPercentage <= 0) {
      this.pendingWithin = 0;
      this.exposures?.stop();
      this.initialScrollApplied = false;
      return;
    }
    const place = placeForPercentage(this.chapters, this.serverPercentage);
    const target = this.chapters[place.index];
    this.pendingWithin = place.withinChapter;
    if (target.key === this.currentKey) {
      this.exposures?.stop();
      this.initialScrollApplied = false;
      return;
    }
    void this.router.navigate(this.chapterLink(target.key), {queryParams: this.chapterQuery, replaceUrl: true});
  }

  /**
   * The chapter page names itself: title, description and the chapter's place in the book. A public chapter's
   * canonical URL drops the companion query, so every reading mode of it is one page to a search engine.
   */
  private describePage(): void {
    const chapter = this.currentChapter;
    if (!chapter || !this.bookTitle) return;
    const language = this.targetLangCode ? this.languageNames.getLanguageName(this.targetLangCode) : '';
    const edition = [language, this.bookLevel].filter(Boolean).join(', ');
    const title = this.displayTitle(chapter);
    const descriptions = this.currentMetadata?.descriptions ?? [];
    const path = this.bookSlug ? `/books/${this.bookSlug}/${chapter.key}` : undefined;
    this.seo.describe({
      title: edition
        ? $localize`${title}:chapter: — ${this.bookTitle}:book: (${edition}:edition:) · Almonium`
        : $localize`${title}:chapter: — ${this.bookTitle}:book: · Almonium`,
      description: descriptions.length
        ? descriptions.join(' ')
        : $localize`Read ${title}:chapter: of ${this.bookTitle}:book: on Almonium.`,
      path,
      structuredData: path && this.bookSlug ? {
        '@type': 'Chapter',
        name: title,
        position: this.currentPlace?.group.number,
        inLanguage: this.targetLangCode?.toLowerCase(),
        url: PageSeoService.url(path),
        isPartOf: {
          '@type': 'Book',
          name: this.bookTitle,
          author: {'@type': 'Person', name: this.bookAuthor},
          url: PageSeoService.url(`/books/${this.bookSlug}`),
        },
      } : undefined,
    });
  }

  // --- The rails ---

  protected get hasContents(): boolean {
    return this.chapters.length > 1 || this.castGroups.length > 0;
  }

  protected toggleContents(): void {
    this.contentsOpen = !this.contentsOpen;
    if (this.contentsOpen && this.isNarrow) {
      this.railView = 'none';
      this.appearanceOpen = false;
    }
    this.closeReaderMenus();
    this.cdRef.markForCheck();
  }

  protected showCharacters(): void {
    this.closeGloss(false);
    if (!this.contentsOpen) this.toggleContents();
    this.showingCast = true;
    this.cdRef.detectChanges();
    this.castTab?.nativeElement.focus({preventScroll: true});
  }

  protected onContentsPick(): void {
    if (this.isNarrow) this.contentsOpen = false;
  }

  protected toggleWords(): void {
    if (this.railView === 'words') {
      this.closeRail();
      return;
    }
    this.railView = 'words';
    this.railFromWords = false;
    if (this.isNarrow) this.contentsOpen = false;
    this.closeReaderMenus();
    this.cdRef.markForCheck();
  }

  protected closeRail(): void {
    this.lightExpression([]);
    this.railView = 'none';
    this.wordCard = null;
    this.railFromWords = false;
    this.cdRef.markForCheck();
  }

  /** On a phone the contents, the words and the companion picker are sheets with the page dimmed behind them. */
  protected get sheetOverPage(): boolean {
    return this.isPhone
      && ((this.contentsOpen && this.hasContents) || this.parallelSettingsOpen || this.railView === 'words' || this.railFromWords);
  }

  /** A tap on the dimmed page; the contents and the picker close on any click outside them already. */
  protected dismissSheets(): void {
    if (this.railView !== 'none') this.closeRail();
  }

  protected backToWords(): void {
    this.lightExpression([]);
    this.railView = 'words';
    this.wordCard = null;
    this.railFromWords = false;
    this.cdRef.markForCheck();
  }

  private showWordCard(card: WordCardRequest, fromWords: boolean, pieces: HTMLElement[] = []): void {
    this.lightExpression(pieces);
    this.wordCard = card;
    this.railView = 'card';
    this.railFromWords = fromWords;
    if (this.isNarrow) this.contentsOpen = false;
    this.closeReaderMenus();
    this.cdRef.markForCheck();
  }

  /** A row in the word list is one target: the rail turns into that word's card, never a page. */
  protected openWordFromList(word: ChapterWord): void {
    const context = wordExcerpt(word).map(part => part.text).join('');
    this.showWordCard({entry: word.lemma, senseId: word.senseId, context, highlight: word.surface, autoSave: false}, true);
  }

  protected onWordSaved(entry: string): void {
    if (this.wordCard?.language && this.wordCard.language !== this.cardLanguage) return;
    this.saveRevision++;
    this.savedEntries = new Set([...this.savedEntries, entry.trim().toLowerCase()]);
    this.cdRef.markForCheck();
  }

  /** The chapter-end ask (J3): the sheet returns here, to this chapter. */
  protected readFree(): void {
    this.returnPath.remember(this.router.url);
    void this.router.navigate(['/auth'], {fragment: 'sign-up'});
  }

  /** The same way out for the rest of the book; the address carries the ask back. */
  protected signUpForRest(): void {
    const url = this.router.parseUrl(this.router.url);
    url.queryParams = {...url.queryParams, rest: '1'};
    this.returnPath.remember(this.router.serializeUrl(url));
    void this.router.navigate(['/auth'], {fragment: 'sign-up'});
  }

  /** The ask is made once: a page opened again from this address does not repeat it. */
  protected restAskMade(): void {
    void this.router.navigate([], {relativeTo: this.route, queryParams: {rest: null}, queryParamsHandling: 'merge', replaceUrl: true});
  }

  /** The mode the text is laid out in: the chosen one, unless Side by side lacks the window for it. */
  protected get effectiveMode(): ParallelMode {
    return this.currentParallelMode === 'side' && !this.sideAvailable ? 'demand' : this.currentParallelMode;
  }

  /** Below the phone width the picker and the companion menu are one sheet (L7). */
  protected get isPhone(): boolean {
    return window.innerWidth < PHONE_MAX_WIDTH;
  }

  /**
   * A click or Enter on a sentence group selects it on both sides (L2); in on-demand mode it also
   * opens the group's companion under the paragraph (L3). The same unit again, or plain text, clears.
   */
  protected onContentClick(event: Event): void {
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('.paragraph-level')) {
      event.preventDefault();
      event.stopPropagation();
      this.toggleParagraph(target);
      return;
    }
    const character = target?.closest<HTMLElement>('.almonium-character');
    if (character && !window.getSelection()?.toString().trim()) {
      const name = character.dataset['characterName'];
      const reminder = character.dataset['characterReminder'];
      if (name && reminder) {
        if (event instanceof KeyboardEvent) event.preventDefault();
        event.stopPropagation();
        if (character === this.glossMark) this.closeGloss(false);
        else this.openGloss(character, reminder, name);
        return;
      }
    }
    const gloss = target?.closest<HTMLElement>('.almonium-gloss');
    const body = gloss?.getAttribute('data-gloss-note');
    if (gloss && body) {
      if (event instanceof KeyboardEvent) event.preventDefault();
      event.stopPropagation();
      if (gloss === this.glossMark) this.closeGloss(false);
      else this.openGloss(gloss, body);
      return;
    }
    const content = this.readerContentRef?.nativeElement;
    const marked = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-sense-id]') : null;
    if ((!this.isParallelViewActive || target?.closest('.showing-original')) && !window.getSelection()?.toString().trim()) {
      if (marked) this.openMarkedWord(marked);
      else if (event instanceof MouseEvent && event.target instanceof HTMLElement &&
        event.target.closest('p, h2, h3, li, blockquote') && !event.target.closest('a, button') && Intl.Segmenter) {
        const tapped = wordAtPoint(event.clientX, event.clientY, event.target, this.cardLanguage);
        if (tapped) this.openTappedWord(event.target, tapped.word, tapped.range, tapped.wider);
        else this.toggleParagraph(event.target);
      }
      return;
    }
    if (!this.isParallelViewActive || !content || window.getSelection()?.toString().trim()) return;
    const unit = this.readerDom.unitAt(content, event.target);
    const alreadySelected = unit.length > 0 && unit.every(element => element.classList.contains('is-aligned-current'));
    if (unit.length === 0 || alreadySelected) {
      this.clearSelection();
      return;
    }
    this.readerDom.mark(content, unit, 'is-aligned-current');
    if (this.effectiveMode === 'demand') {
      this.readerDom.openCompanionFor(content, unit, !isReducedMotion(this.document.documentElement));
    }
  }

  protected onGlossSpace(event: Event): void {
    if (event.target instanceof Element && event.target.closest('.almonium-gloss, .almonium-character')) {
      this.onContentClick(event);
    }
  }

  /**
   * A reader note (J12) opens against its phrase and never covers it: below the phrase from its
   * left edge, or above it when the note would pass the bottom of the view. On a phone it is a
   * short sheet (J13), and the text scrolls if the sheet would cover the phrase.
   */
  private openGloss(mark: HTMLElement, body: string, characterName?: string): void {
    this.closeGloss(false);
    const quote = mark.textContent?.trim().replace(/\s+/g, ' ') ?? '';
    this.glossMark = mark;
    mark.classList.add('is-open');
    mark.setAttribute('aria-expanded', 'true');
    this.activeGloss = {
      quote: characterName ?? quote, body, headword: characterName ? null : glossHeadword(quote),
      character: !!characterName,
    };
    this.cdRef.detectChanges();
    this.placeGloss();
  }

  private placeGloss(): void {
    const note = this.glossNoteRef?.nativeElement;
    const mark = this.glossMark;
    const wrapper = this.readerContentWrapperRef?.nativeElement;
    if (!note || !mark || !wrapper) return;
    if (!mark.isConnected) {
      this.closeGloss(false);
      return;
    }
    note.style.top = '';
    note.style.left = '';
    if (this.isPhone) {
      const hidden = mark.getBoundingClientRect().bottom - (window.innerHeight - note.offsetHeight - 16);
      if (hidden > 0) wrapper.scrollTop += hidden;
      return;
    }
    // A phrase that wraps is several boxes: the note goes under the last one, or over the first,
    // and starts where the last one starts, which keeps it over the column either way.
    const lines = mark.getClientRects();
    const first = lines[0] ?? mark.getBoundingClientRect();
    const last = lines[lines.length - 1] ?? first;
    const parent = note.offsetParent ?? wrapper;
    const origin = parent.getBoundingClientRect();
    const view = wrapper.getBoundingClientRect();
    const bar = this.paginationControlsRef?.nativeElement.getBoundingClientRect();
    const viewBottom = Math.min(view.bottom, bar && bar.height > 0 ? bar.top : view.bottom);
    const gap = 10;
    const below = last.bottom + gap + note.offsetHeight <= viewBottom;
    const top = below ? last.bottom + gap : first.top - gap - note.offsetHeight;
    const left = Math.max(view.left + 16, Math.min(last.left, view.right - 16 - note.offsetWidth));
    note.style.top = `${top - origin.top}px`;
    note.style.left = `${left - origin.left}px`;
  }

  protected closeGloss(returnFocus: boolean): void {
    const mark = this.glossMark;
    this.glossMark = null;
    mark?.classList.remove('is-open');
    mark?.setAttribute('aria-expanded', 'false');
    if (!this.activeGloss) return;
    this.activeGloss = null;
    if (returnFocus && mark?.isConnected) mark.focus();
    this.cdRef.markForCheck();
  }

  /** Look up swaps the note for the word card in the rail (G1), with the phrase's sentence as context. */
  protected lookUpGloss(gloss: GlossNote): void {
    if (!gloss.headword) return;
    const {paragraph, language} = this.lookupPassage(this.glossMark, gloss.quote);
    const match = this.glossMark?.querySelector<HTMLElement>('[data-sense-id]');
    if (match && match.textContent?.trim() === gloss.quote) {
      this.closeGloss(false);
      this.openMarkedWord(match);
      return;
    }
    const context = sentenceAround(paragraph, gloss.quote).slice(0, 500);
    this.closeGloss(false);
    this.showWordCard({entry: gloss.headword, language, context, highlight: gloss.headword, autoSave: false}, false);
  }

  /** On the phone sheet a swipe down closes the note (J13). */
  private glossSwipeStart: number | null = null;

  protected onGlossTouchStart(event: TouchEvent): void {
    this.glossSwipeStart = event.touches[0]?.clientY ?? null;
  }

  protected onGlossTouchEnd(event: TouchEvent): void {
    const end = event.changedTouches[0]?.clientY;
    if (this.glossSwipeStart !== null && end !== undefined && end - this.glossSwipeStart > 48) this.closeGloss(false);
    this.glossSwipeStart = null;
  }

  /** Clears the selected unit and closes the companion block it opened. */
  protected clearSelection(): boolean {
    const content = this.readerContentRef?.nativeElement;
    if (!content) return false;
    const hadSelection = content.querySelector('.is-aligned-current, .companion-block') !== null;
    this.readerDom.mark(content, [], 'is-aligned-current');
    this.readerDom.closeCompanionBlock(content);
    return hadSelection;
  }

  private setCompanionChapters(html: string): void {
    const pages = splitBookChapters(html, this.targetLangCode);
    this.companionChapters = new Map(pages.map(page => [page.key, page]));
    this.primaryColumnShare = primaryColumnShare(pages.map(page => page.html), this.targetLangCode ?? '', this.fluentLangCode ?? '');
  }

  /** An inline run or an open translation can sit inside the primary paragraph. Keep the two texts separate. */
  private lookupPassage(element: Element | null, fallback: string, range?: Range) {
    const companion = element?.closest('.companion-run, .companion-paragraph, .companion-block, .sbs-cell--companion');
    const language = companion ? this.companionEdition?.language : this.cardLanguage;
    const source = companion ?? element?.closest('.segment, .sbs-segment, p, h2, h3, li, blockquote, div');
    const normalized = (copy: Element | DocumentFragment) => {
      if (!companion) copy.querySelectorAll('.companion-run, .companion-source, .companion-block').forEach(node => node.remove());
      return (copy.textContent ?? '').trimStart().replace(/\s+/g, ' ');
    };
    const paragraph = source ? normalized(source.cloneNode(true) as Element).trimEnd() || fallback : fallback;
    if (!range || !source?.contains(range.startContainer)) return {language, paragraph};
    const prefix = document.createRange();
    prefix.selectNodeContents(source);
    prefix.setEnd(range.startContainer, range.startOffset);
    // A recognized abbreviation can begin before the tapped segment.
    const at = normalized(prefix.cloneContents()).length;
    const index = paragraph.lastIndexOf(fallback, at);
    const start = index >= 0 && index + fallback.length > at ? index : at + (/^\s*/.exec(paragraph.slice(at))?.[0].length ?? 0);
    return {language, paragraph, index: paragraph.startsWith(fallback, start) ? start : undefined};
  }

  /**
   * A tap on one part of "z. B.", of "и т. д." or on the n of "n°" opens the whole abbreviation when the dictionary
   * knows it, the widest it knows, and the word alone when it knows none ("No. Yes." looks the same) or cannot be
   * asked.
   */
  private openTappedWord(target: HTMLElement, word: string, range: Range, wider: string[] = []): void {
    const {language} = this.lookupPassage(target, word);
    const [first, ...rest] = wider;
    if (!first || !language) {
      this.openMarkedWord(target, word, range);
      return;
    }
    this.discover.recognizes(first, language).subscribe({
      next: known => (known ? this.openMarkedWord(target, first, range) : this.openTappedWord(target, word, range, rest)),
      error: () => this.openMarkedWord(target, word, range),
    });
  }

  private openMarkedWord(mark: HTMLElement, text = mark.textContent?.trim(), tapped?: Range): void {
    if (!text || text.length > 80) return;
    const range = tapped ?? document.createRange();
    if (!tapped) range.selectNodeContents(mark);
    const {paragraph, language, index} = this.lookupPassage(mark, text, range);
    const place = wordContext(paragraph, text, index);
    const pieces = expressionPieces(mark);
    // Each piece is found in the paragraph the way the tapped one was, then placed in the quoted sentence.
    const marks = contextMarks(place, index, pieces.map(piece => {
      const whole = document.createRange();
      whole.selectNodeContents(piece);
      const word = piece.textContent?.trim() ?? '';
      return {index: this.lookupPassage(piece, word, whole).index, length: word.length};
    }));
    this.showWordCard({entry: text, ...place, highlight: text, marks,
      senseId: mark.dataset['senseId'], language, autoSave: false}, false, pieces);
  }

  private lightExpression(pieces: HTMLElement[]): void {
    this.litExpression.forEach(piece => piece.classList.remove('is-expression-piece'));
    pieces.forEach(piece => piece.classList.add('is-expression-piece'));
    this.litExpression = pieces;
  }

  protected captureLookupSelection(): void {
    const selection = window.getSelection();
    const content = this.readerContentRef?.nativeElement;
    if (!selection || selection.isCollapsed || !content || !selection.anchorNode || !content.contains(selection.anchorNode)) {
      return;
    }
    const text = selection.toString().trim().replace(/\s+/g, ' ');
    this.resetTranslation();
    this.selectedLookupText = '';
    if (!text || !selection.focusNode || !content.contains(selection.focusNode)) return;
    const range = selection.getRangeAt(0);
    const mark = range.startContainer.parentElement?.closest<HTMLElement>('[data-sense-id]');
    if (mark && mark.contains(range.endContainer) && mark.textContent?.trim() === text) {
      this.openMarkedWord(mark);
      return;
    }
    const {paragraph, language, index} = this.lookupPassage(range.startContainer instanceof Element
      ? range.startContainer : range.startContainer.parentElement, text, range);
    // Keep taps and short expressions in the dictionary. Sentence punctuation also works for unspaced scripts.
    if (text.length <= 80 && text.split(' ').length <= 3 && !/[.!?…。！？]["»”’)]?$/u.test(text)) {
      const {context, wordStart} = wordContext(paragraph, text, index);
      this.selectedLookupText = '';
      this.selectedLookupContext = '';
      this.showWordCard({entry: text, language, context, wordStart, highlight: '', autoSave: false}, false);
    } else {
      this.selectedLookupText = text;
      this.selectedLookupContext = wordContext(paragraph, text, index).context;
      this.selectedLookupLanguage = language;
      const slug = language && language !== this.cardLanguage ? this.companionSlug : this.bookSlug;
      this.selectedPassagePath = this.signedIn && this.bookSlug && slug && this.currentChapter
        ? passagePath(slug, this.currentChapter.key, text) : null;
      if (Array.from(text).length > 2000) this.selectionError = $localize`Select up to 2,000 characters to translate.`;
      this.selectedLookupRange = range.cloneRange();
      this.cdRef.detectChanges();
      this.placeSelectionPill();
    }
    this.cdRef.markForCheck();
  }

  /**
   * The pill (N7) sits 6px under the selection's last line from its left edge, or over its first line when the
   * view has no room below, and never leaves the text column. It scrolls with the text it belongs to.
   */
  private placeSelectionPill(): void {
    const pill = this.selectionPillRef?.nativeElement;
    const wrapper = this.readerContentWrapperRef?.nativeElement;
    const column = this.readerContentRef?.nativeElement.getBoundingClientRect();
    const lines = Array.from(this.selectedLookupRange?.getClientRects() ?? []).filter(line => line.width > 0);
    if (!pill || !wrapper || !column || lines.length === 0) return;
    const bottom = Math.max(...lines.map(line => line.bottom));
    const top = Math.min(...lines.map(line => line.top));
    const start = Math.min(...lines.filter(line => bottom - line.bottom < line.height / 2).map(line => line.left));
    const origin = (pill.offsetParent ?? wrapper).getBoundingClientRect();
    const gap = 6;
    const viewport = wrapper.getBoundingClientRect();
    const below = bottom + gap + pill.offsetHeight <= viewport.bottom;
    const left = Math.max(column.left, Math.min(start, column.right - pill.offsetWidth));
    const y = below ? bottom + gap : top - gap - pill.offsetHeight;
    pill.style.top = `${Math.max(viewport.top + gap, Math.min(y, viewport.bottom - pill.offsetHeight - gap)) - origin.top}px`;
    pill.style.left = `${left - origin.left}px`;
  }

  /** The language the card translates into: the pair being read, else the reader's first other fluent language. */
  protected get cardTranslationLanguage(): LanguageCode {
    if (this.fluentLangCode && this.fluentLangCode !== this.targetLangCode) return this.fluentLangCode as LanguageCode;
    const fluent = this.userInfoService.currentUserInfo?.fluentLangs.find(language => language !== this.targetLangCode);
    if (fluent) return fluent;
    return this.targetLangCode === LanguageCode.EN ? LanguageCode.UK : LanguageCode.EN;
  }

  protected get cardLanguage(): LanguageCode {
    return (this.targetLangCode as LanguageCode | null) ?? LanguageCode.EN;
  }

  private resetTranslation(): void {
    this.translationRequest?.unsubscribe();
    this.selectionResult = this.selectionError = '';
    this.translatingSelection = false;
  }

  protected get selectionTooLong(): boolean {
    return Array.from(this.selectedLookupText).length > 2000;
  }

  protected get selectionTarget(): LanguageCode {
    return this.selectedLookupLanguage && this.selectedLookupLanguage !== this.cardLanguage
      ? this.cardLanguage : this.cardTranslationLanguage;
  }

  protected translateSelection(): void {
    if (!this.selectedLookupText || this.selectionTooLong || this.translatingSelection) return;
    if (!this.signedIn) {
      this.returnPath.remember(this.router.url);
      void this.router.navigate(['/auth'], {fragment: 'sign-in'});
      return;
    }
    this.translatingSelection = true;
    this.selectionError = '';
    const finish = () => {
      this.translatingSelection = false;
      this.cdRef.detectChanges();
      this.placeSelectionPill();
    };
    this.translationRequest = this.passageTranslation.translate(this.selectedLookupLanguage ?? this.cardLanguage,
      this.selectionTarget, [this.selectedLookupText], 'reader').pipe(takeUntil(this.destroy$)).subscribe({
      next: ([line]) => {
        if (line) this.encounters.record({language: this.selectedLookupLanguage ?? this.cardLanguage,
          entries: [this.selectedLookupText], kind: 'TRANSLATED', source: 'READER',
          context: this.selectedLookupContext || undefined, bookTitle: this.bookTitle, chapter: this.currentPlace?.group.number});
        this.selectionResult = line;
        finish();
      },
      error: error => {
        this.selectionError = httpStatus(error) === 429 ? $localize`Translation limit reached. Try again later.`
          : $localize`Translation unavailable. Try again.`;
        finish();
      },
    });
  }

  protected sharePassage(): void {
    const path = this.selectedPassagePath;
    if (!path) return;
    this.dismissLookupSelection();
    void this.chatShare.open(path);
  }

  protected openSelectionInDiscover(): void {
    if (!this.selectedLookupText) return;
    void this.router.navigate(['/discover'], {
      queryParams: {text: this.selectedLookupText, context: this.selectedLookupContext, language: this.selectedLookupLanguage},
    });
  }

  protected dismissLookupSelection(): void {
    this.resetTranslation();
    this.selectedLookupText = '';
    this.selectedLookupContext = '';
    this.selectedLookupRange = null;
    window.getSelection()?.removeAllRanges();
    this.cdRef.markForCheck();
  }

  private handleLoadError(loadType: 'base' | 'parallel', message: string): void {
    if (loadType === 'parallel') {
      logger.error('Reader Error:', message);
      this.parallelError = $localize`The companion text could not be loaded: ${message}:message:`;
      this.isLoadingParallel = false;
      this.revertToBaseContent();
      this.cdRef.markForCheck();
      return;
    }
    this.handleError($localize`Error loading base content: ${message}:message:`);
    this.isLoading = false;
    this.cdRef.markForCheck();
  }

  ngAfterViewInit(): void {
    this.updateScrollState();
    this.cdRef.markForCheck();
  }

  ngAfterViewChecked(): void {
    const content = this.readerContentRef?.nativeElement;
    const source = this.paragraphSource;
    if (content && source) this.paragraphOriginal.decorate(content, source.cefrLevel ?? '↔');
    this.attemptInitialScroll();
  }

  ngOnDestroy(): void {
    this.isDestroyed = true;
    this.exposures?.stop();
    this.clearScrollHoldTimers();
    this.clearScheduledWork();
    this.baseLoadSubscription?.unsubscribe();
    this.bookDetailsSubscription?.unsubscribe();
    this.parallelLoadSubscription?.unsubscribe();
    this.vocabularyStatusSubscription?.unsubscribe();
    this.updateScrollState();
    this.saveProgressOnExit(false);
    this.endPassageLook();
    this.learningActivity.stop();
    this.seo.clear();
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** Reading counts for the harness whether or not the book's own progress is stored on the server. */
  private startCountingReadingTime(language: LanguageCode): void {
    if (this.userInfoService.currentUserInfo) this.learningActivity.start('READ', language);
  }

  private loadBookHtml(bookId: string, isBase = false): void {
    if (isBase) {
      this.isLoading = true;
      this.isParallelViewActive = false;
    } else {
      this.isLoadingParallel = true;
    }
    this.errorMessage = null;
    if (isBase) this.baseBookHtmlContent = '';
    this.bookHtmlContent = '';
    this.cdRef.markForCheck();

    const stream$ = isBase
      ? this.readService.loadText(this.source!)
      : this.readService.getPublicParallelText(bookId, this.companionSlug!);

    if (isBase) this.baseLoadSubscription?.unsubscribe();
    const subscription = stream$.pipe(takeUntil(this.destroy$)).subscribe({
      next: (response) => {
        if (response.status === 200 && response.body) {
          try {
            const fetchedHtml = this.readerDom.decode(response.body);
            if (isBase) {
              this.baseBookHtmlContent = fetchedHtml;
              this.chapters = splitBookChapters(fetchedHtml, this.targetLangCode);
              if (this.bookSlug && this.levels.length > 1) this.levelPages.set(this.bookSlug, of(this.chapters));
              this.groupPages();
            } else {
              this.setCompanionChapters(fetchedHtml);
              this.isParallelViewActive = true;
            }
            this.isLoading = false;
            if (!isBase) this.isLoadingParallel = false;
            this.errorMessage = null;
            logger.debug(`Loaded ${isBase ? 'base' : 'parallel'} HTML content.`);
            this.applyChapter();
          } catch (e) {
            this.handleLoadError(isBase ? 'base' : 'parallel', $localize`Failed to decode content: ${e instanceof Error ? e.message : String(e)}:reason:`);
          }
        } else {
          this.handleLoadError(isBase ? 'base' : 'parallel', $localize`Failed to load content. Status: ${response.status}:status:`);
        }
      },
      error: (error) => {
        if (isBase && isUnavailableInCountry(error)) {
          this.showUnavailable();
          return;
        }
        const message = isUnavailableInCountry(error)
          ? $localize`It isn’t available in your country.`
          : getErrorMessage(error, $localize`Unknown error loading content.`);
        this.handleLoadError(isBase ? 'base' : 'parallel', message);
      },
    });
    if (isBase) this.baseLoadSubscription = subscription;
  }

  private get presentation(): string {
    return this.isParallelViewActive ? `parallel:${this.companionSlug}:${this.effectiveMode}` : 'base';
  }

  /** Opens the chapter at its kept place, once its text has laid out. */
  private attemptInitialScroll(): void {
    if (this.isDestroyed || this.initialScrollApplied || this.isLoading || this.isLoadingParallel || this.missingChapter) return;
    const wrapper = this.readerContentWrapperRef?.nativeElement;
    const content = this.readerContentRef?.nativeElement;
    if (!wrapper || !content || !this.bookHtmlContent || wrapper.scrollHeight <= 0) return;

    const position = this.initialPosition;
    const passage = this.passageLook === null ? null : findPassage(content, this.passageLook);
    const target = this.levelTarget;
    this.levelTarget = undefined;
    if (target?.slug === this.bookSlug && target.key === this.currentKey) {
      this.initialPosition = null;
      this.pendingWithin = null;
      this.setScrollTop(levelScrollTop(wrapper, content, target.place));
    } else if (passage) {
      // A sentence to look at: it opens a third of the way down the page, tinted. The kept place is not applied,
      // and a chapter that does not hold the sentence opens as it would have without it.
      if (position?.chapter === this.currentKey) this.initialPosition = null;
      this.pendingWithin = null;
      const top = wrapper.scrollTop + passage.getBoundingClientRect().top - wrapper.getBoundingClientRect().top;
      this.setScrollTop(top - wrapper.clientHeight / 3);
      highlightPassage(passage);
      this.passageLookRange = passage;
    } else if (position?.chapter === this.currentKey) {
      const resolvable = position.presentation === this.presentation ? position : {...position, anchor: null};
      const targetScrollTop = this.readerDom.scrollTopForPosition(wrapper, content, resolvable);
      logger.debug(`Restoring the kept place at ${targetScrollTop}px.`);
      this.setScrollTop(targetScrollTop);
      this.initialPosition = null;
    } else if (this.pendingWithin !== null) {
      this.scrollToPercentage(this.pendingWithin * 100);
      this.pendingWithin = null;
    } else {
      this.setScrollTop(0);
    }
    this.passageLookTop = this.lookOffset(wrapper);
    this.initialScrollApplied = true;
    this.updateScrollState();
    this.dropPassageFromAddress();
  }

  /** The sentence was looked for once; the address goes back to the chapter's own, as it does after a returned word. */
  private dropPassageFromAddress(): void {
    if (!this.route.snapshot.queryParamMap.has('passage')) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {passage: null},
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  private revertToBaseContent(): void {
    if (!this.isParallelViewActive && this.fluentLangCode === null && this.companionChapters.size === 0) return;
    this.isParallelViewActive = false;
    this.companionChapters.clear();
    this.fluentLangCode = null;
    this.companionSlug = null;
    this.isLoadingParallel = false;
    // The same place in the same chapter, in the base rendering.
    this.pendingWithin = this.currentScrollPercentage / 100;
    this.applyChapter();
  }

  /** Server-side progress and the parallel options a signed-in reader has. */
  private fetchBookData(bookId: string): void {
    this.bookDetailsSubscription?.unsubscribe();
    this.bookDetailsSubscription = this.readService.getMiniBookDetailsById(bookId).pipe(takeUntil(this.destroy$)).subscribe({
      next: (book) => {
        if (!book) return;
        this.targetLangCode = book.language;
        this.parallelVersions = book.languageVariants.filter(t => t.aligned && t.id !== bookId && t.language !== book.language);
        this.primaryEdition = book.languageVariants.find(t => t.id === bookId);
        this.serverPercentage = book.progressPercentage ?? 0;
        this.tryResumeFromServer();
        this.cdRef.markForCheck();
      },
      error: (error) => logger.error('Error fetching book details for parallel options:', error)
    });
  }

  private showUnavailable(): void {
    this.unavailable = true;
    this.isLoading = false;
    this.currentScrollPercentage = 0;
    this.cdRef.markForCheck();
  }

  /** Nothing to read: the book failed to load, or the reader's country may not open it. */
  protected get blocked(): boolean {
    return this.errorMessage !== null || this.unavailable;
  }

  private handleError(message: string): void {
    logger.error("Reader Error:", message);
    this.errorMessage = message;
    this.isLoading = false;
    this.currentScrollPercentage = 0;
    this.cdRef.markForCheck();
  }

  // --- Event Listeners Setup ---
  private setupResizeListener(): void {
    this.resizeSubject.pipe(
      debounceTime(this.RESIZE_DEBOUNCE_TIME),
      takeUntil(this.destroy$)
    ).subscribe(() => {
      this.sideAvailable = window.innerWidth >= SIDE_BY_SIDE_MIN_WIDTH;
      this.updateScrollState();
      this.cdRef.markForCheck();
    });
  }

  @HostListener('window:resize')
  protected onWindowResize(): void {
    if (this.activeGloss) this.placeGloss();
    if (this.selectedLookupText) this.placeSelectionPill();
    this.resizeSubject.next();
  }

  private setupSliderListener(): void {
    this.sliderValueSubject.pipe(
      debounceTime(this.SLIDER_DEBOUNCE_TIME),
      distinctUntilChanged(),
      takeUntil(this.destroy$)
    ).subscribe(percentage => this.scrollToPercentage(percentage));
  }

  private setupScrollListener(): void {
    this.scrollEvent$.pipe(
      throttleTime(this.SCROLL_UPDATE_THROTTLE_TIME, undefined, {leading: true, trailing: true}),
      takeUntil(this.destroy$)
    ).subscribe(() => {
      if (!this.isScrollingProgrammatically) {
        this.ngZone.run(() => {
          this.updateScrollState();
          this.cdRef.markForCheck();
        });
      }
    });
  }

  // --- Scrolling Logic (Native) ---

  protected onWrapperScroll(event: Event): void {
    this.ngZone.runOutsideAngular(() => this.scrollEvent$.next(event));
  }

  private observeVisibleWords(): void {
    const content = this.readerContentRef?.nativeElement;
    const wrapper = this.readerContentWrapperRef?.nativeElement;
    if (this.isDestroyed || !this.signedIn || !this.initialScrollApplied || !content || !wrapper
      || !this.savedEntries.size || !this.targetLangCode || this.passageLook !== null) return;
    this.exposures ??= new ReadingExposures();
    this.exposures.schedule(content, wrapper, this.savedEntries, this.targetLangCode, (entries, visit) => {
      this.encounters.record({language: this.cardLanguage, source: 'READER', kind: 'DISPLAYED', entries, visit,
        bookTitle: this.bookTitle, chapter: this.currentPlace?.group.number});
    });
  }

  private updateScrollState(): void {
    if (!this.readerContentWrapperRef) return;
    const state = this.readerDom.getScrollState(this.readerContentWrapperRef.nativeElement);
    this.isAtScrollTop = state.isAtTop;
    this.isAtScrollBottom = state.isAtBottom;
    if (state.percentage !== this.currentScrollPercentage) this.currentScrollPercentage = state.percentage;
    // A look at a passage is not reading: it neither finishes the book nor moves the reader's place, until the
    // reader has scrolled a whole page on from where it opened.
    if (this.passageLook !== null) {
      const wrapper = this.readerContentWrapperRef.nativeElement;
      const pagesAway = wrapper.clientHeight > 0 ? Math.abs(this.lookOffset(wrapper) - this.passageLookTop) / wrapper.clientHeight : 0;
      if (!this.initialScrollApplied || pagesAway < 1) return;
      this.endPassageLook();
    }
    if (state.isAtBottom && this.initialScrollApplied && this.trackProgress && this.bookSlug && this.bookId && this.currentIndex >= 0 && !this.nextChapter && !this.sample) {
      this.bookFinished = true;
    }

    if (this.initialScrollApplied && this.currentIndex >= 0 && this.readerContentRef?.nativeElement) {
      this.observeVisibleWords();
      const captured = this.readerDom.capturePosition(
        this.readerContentWrapperRef.nativeElement,
        this.readerContentRef.nativeElement,
      );
      const position: ReaderPosition = {...captured, chapter: this.currentKey, presentation: this.presentation};
      this.progressTracker.update(
        bookPercentage(this.chapters, this.currentIndex, state.percentage / 100),
        position,
        {chapter: this.currentKey},
      );
    }
  }

  private scrollToPercentage(percentage: number): void {
    if (!this.readerContentWrapperRef?.nativeElement) return;
    const element = this.readerContentWrapperRef.nativeElement;
    const targetScrollTop = this.readerDom.scrollTopForPercentage(element, percentage);
    this.setScrollTop(targetScrollTop ?? 0);
  }

  private setScrollTop(value: number): void {
    if (!this.readerContentWrapperRef) return;
    const element = this.readerContentWrapperRef.nativeElement;
    const clampedValue = this.readerDom.clampScrollTop(element, value);
    if (Math.round(element.scrollTop) === Math.round(clampedValue)) return;

    this.isScrollingProgrammatically = true;
    element.scrollTop = clampedValue;
    this.ngZone.run(() => {
      this.updateScrollState();
      this.cdRef.markForCheck();
    });
    this.ngZone.runOutsideAngular(() => {
      if (this.scrollFlagTimeoutId !== null) clearTimeout(this.scrollFlagTimeoutId);
      this.scrollFlagTimeoutId = setTimeout(() => {
        this.scrollFlagTimeoutId = null;
        this.isScrollingProgrammatically = false;
      }, this.SCROLL_UPDATE_THROTTLE_TIME + 50);
    });
  }

  protected onSliderInput(event: Event): void {
    this.endPassageLook();
    const value = parseInt((event.target as HTMLInputElement).value, 10);
    this.currentScrollPercentage = value;
    this.sliderValueSubject.next(value);
  }

  // --- Navigation ---

  /** The arrows are only ever absent at the book's ends; at a chapter's end they turn the page. */
  protected get canGoForward(): boolean { return !this.isAtScrollBottom || this.nextChapter !== null; }
  protected get canGoBack(): boolean { return !this.isAtScrollTop || this.previousChapter !== null; }

  protected nextPage(): void {
    if (!this.readerContentWrapperRef) return;
    this.endPassageLook();
    const element = this.readerContentWrapperRef.nativeElement;
    if (this.isAtScrollBottom) {
      const next = this.nextChapter;
      if (next) this.goToChapter(next.key);
      return;
    }
    this.setScrollTop(element.scrollTop + element.clientHeight * 0.95);
  }

  protected prevPage(): void {
    if (!this.readerContentWrapperRef) return;
    this.endPassageLook();
    const element = this.readerContentWrapperRef.nativeElement;
    if (this.isAtScrollTop) {
      const previous = this.previousChapter;
      if (previous) this.goToChapter(previous.key);
      return;
    }
    this.setScrollTop(element.scrollTop - element.clientHeight * 0.95);
  }

  private performScrollStep(direction: 'prev' | 'next'): void {
    if (!this.readerContentWrapperRef) return;
    const element = this.readerContentWrapperRef.nativeElement;
    this.setScrollTop(element.scrollTop + (direction === 'prev' ? -this.SCROLL_STEP_PX : this.SCROLL_STEP_PX));
  }

  // --- Touch & Hold Scroll ---
  protected onTouchStart(): void {
    this.isTouching = true;
    this.clearScrollHoldTimers();
  }

  protected onTouchMove(): void { /* Browser handles native scroll */ }
  protected onTouchEnd(): void { this.isTouching = false; }
  protected onTouchCancel(): void { this.isTouching = false; }

  protected clearScrollHoldTimers(): void {
    if (this.scrollHoldTimeoutId) {
      clearTimeout(this.scrollHoldTimeoutId);
      this.scrollHoldTimeoutId = null;
    }
    if (this.scrollIntervalId) {
      clearInterval(this.scrollIntervalId);
      this.scrollIntervalId = null;
    }
    this.isHoldingForScroll = false;
  }

  protected startScrollHold(direction: 'prev' | 'next'): void {
    if (this.isTouching) return;
    this.clearScrollHoldTimers();
    this.isHoldingForScroll = false;
    this.scrollHoldTimeoutId = setTimeout(() => {
      this.isHoldingForScroll = true;
      this.scrollIntervalId = setInterval(() => {
        if (this.isTouching) {
          this.clearScrollHoldTimers();
          return;
        }
        this.performScrollStep(direction);
      }, this.SCROLL_INTERVAL_DELAY);
    }, this.SCROLL_HOLD_DELAY);
  }

  protected stopScrollHold(triggerAction: 'prev' | 'next'): void {
    const wasHoldScrollActive = this.isHoldingForScroll;
    this.clearScrollHoldTimers();
    if (!wasHoldScrollActive && !this.isTouching) {
      if (triggerAction === 'prev') this.prevPage();
      else this.nextPage();
    }
  }

  // --- Keyboard Nav ---
  @HostListener('window:keydown', ['$event'])
  handleKeyboardEvent(event: KeyboardEvent) {
    if (this.isLoading) return;
    const target = event.target as HTMLElement;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(target?.tagName?.toUpperCase())) return;
    if (event.ctrlKey || event.altKey || event.metaKey) return;

    let handled = false;
    switch (event.key) {
      case 'ArrowLeft':
      case 'PageUp':
        this.prevPage();
        handled = true;
        break;
      case 'ArrowRight':
      case 'PageDown':
      case ' ':
        this.nextPage();
        handled = true;
        break;
      case 'ArrowUp':
        this.performScrollStep('prev');
        handled = true;
        break;
      case 'ArrowDown':
        this.performScrollStep('next');
        handled = true;
        break;
      case 'Home':
        this.setScrollTop(0);
        handled = true;
        break;
      case 'End':
        if (this.readerContentWrapperRef) {
          const element = this.readerContentWrapperRef.nativeElement;
          this.setScrollTop(element.scrollHeight - element.clientHeight);
        }
        handled = true;
        break;
      case 'Escape':
        if (this.activeGloss) {
          this.closeGloss(true);
          handled = true;
        } else if (this.appearanceOpen) {
          this.closeAppearance();
          handled = true;
        } else if (this.selectedLookupText) {
          this.dismissLookupSelection();
          handled = true;
        } else if (this.parallelSettingsOpen) {
          this.closeParallelSettings();
          handled = true;
        } else if (this.clearSelection()) {
          handled = true;
        } else if (this.railView !== 'none') {
          this.closeRail();
          handled = true;
        } else if (this.contentsOpen && this.isNarrow) {
          this.contentsOpen = false;
          this.cdRef.markForCheck();
          handled = true;
        }
        break;
    }
    if (handled) event.preventDefault();
  }

  // --- Whitespace Click ---
  /** A click on the empty ground beside the column turns the page; anything with content in it does not. */
  protected onWrapperClick(event: MouseEvent): void {
    if (!this.readerContentWrapperRef) return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    const isGround = ['reader-content-wrapper', 'reader-reading-layout', 'reader-column'].some(name => target.classList.contains(name));
    if (!isGround) return;
    const wrapperRect = this.readerContentWrapperRef.nativeElement.getBoundingClientRect();
    if (event.clientX > wrapperRect.left + wrapperRect.width / 2) this.nextPage();
    else this.prevPage();
  }

  /** The unit under the pointer or focus lights on both sides at once (L); leaving the text clears it. */
  protected onContentHover(event: Event): void {
    const content = this.readerContentRef?.nativeElement;
    if (!content || !this.isParallelViewActive) return;
    this.readerDom.mark(content, this.readerDom.unitAt(content, event.target), 'is-lit');
  }

  protected clearLit(): void {
    const content = this.readerContentRef?.nativeElement;
    if (content) this.readerDom.mark(content, [], 'is-lit');
  }

  @HostListener('document:click', ['$event'])
  protected closeOverlays(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Node)) return;
    // A reader note closes on any click outside it; a click on another mark opens that one instead.
    if (this.activeGloss && !this.glossNoteRef?.nativeElement.contains(target)) {
      this.closeGloss(false);
    }
    // The pill belongs to its selection: it goes with it, or with a click anywhere but the text.
    const pill = this.selectionPillRef?.nativeElement;
    if (this.selectedLookupText && !(pill && event.composedPath().includes(pill))
      && (window.getSelection()?.isCollapsed || !this.readerContentRef?.nativeElement.contains(target))) {
      this.resetTranslation();
      this.selectedLookupText = '';
      this.selectedLookupContext = '';
      this.selectedLookupRange = null;
      this.cdRef.markForCheck();
    }
    // The picker closes on any click outside it and outside what opens it.
    if (this.parallelSettingsOpen
      && !this.settingsPanel?.nativeElement.contains(target)
      && !(target instanceof Element && target.closest('.chapter-head__mode, app-parallel-translation, tui-data-list'))) {
      this.closeParallelSettings();
    }
    // The appearance panel closes on a click outside it; a second click on Aa is the toggle's own business.
    if (this.appearanceOpen
      && !this.appearancePanel?.nativeElement.contains(target)
      && !this.appearanceToggle?.nativeElement.contains(target)) {
      this.closeAppearance();
    }
    // A click away from the text clears the selected sentence group (L).
    if (target instanceof Element && !target.closest('.reader-content, .parallel-settings-panel, tui-data-list, .pagination-controls')) {
      this.clearSelection();
    }
    // The contents sheet on a narrow screen closes like a menu.
    if (this.contentsOpen && this.isNarrow
      && !this.contentsSheet?.nativeElement.contains(target)
      && !this.contentsToggle?.nativeElement.contains(target)) {
      this.contentsOpen = false;
      this.cdRef.markForCheck();
    }
  }

  /**
   * The bar's companion button: on a phone, or with a companion open, it is the picker (L5, L7),
   * which also lists the editions on a phone; otherwise the companion menu.
   */
  protected openCompanionMenu(dropdown: TuiDropdownDirective): void {
    if (this.isNarrow) this.contentsOpen = false;
    this.companionNavigationDropdown = dropdown;
    if (this.isPhone || this.isParallelViewActive) {
      dropdown.toggle(false);
      this.toggleParallelSettings();
      return;
    }
    this.closeParallelSettings();
    dropdown.toggle(true);
    this.cdRef.markForCheck();
  }

  /** The picker's Change link: the companion menu in place of the picker. */
  protected changeCompanion(): void {
    this.closeParallelSettings();
    this.companionNavigationDropdown?.toggle(true);
    this.cdRef.markForCheck();
  }

  /** The companion edition now open, if any. */
  protected get companionEdition(): BookLanguageVariant | undefined {
    return this.parallelVersions.find(item => item.editionSlug === this.companionSlug);
  }

  /** The header's pair line (L1): codes in mono, then the companion's language and kind in words. */
  protected get primaryCode(): string {
    return [this.targetLangCode, this.bookLevel].filter(Boolean).join(' ');
  }

  protected get companionCode(): string {
    const edition = this.companionEdition;
    return edition ? [edition.language, edition.cefrLevel].filter(Boolean).join(' ') : '';
  }

  /** Only editions on the same block tree share a chapter sequence. */
  protected get sharedChapters(): boolean {
    const primary = this.primaryEdition;
    const companion = this.companionEdition;
    return !!primary && !!companion
      && (primary.sourceEditionSlug ?? primary.editionSlug) === (companion.sourceEditionSlug ?? companion.editionSlug);
  }

  protected get readingLanguage(): string {
    const companion = this.companionEdition;
    if (!companion || !this.sharedChapters || !this.isParallelViewActive || !this.currentChapter) return '';
    const user = this.userInfoService.currentUserInfo;
    if (user && !user.learners.some(learner => learner.active && learner.language === companion.language)) return '';
    return this.languageNames.getLanguageName(companion.language);
  }

  private get paragraphSource(): BookLanguageVariant | undefined {
    const primary = this.primaryEdition;
    return primary?.editionType === 'adaptation'
      ? this.levels.find(item => item.editionSlug === primary.sourceEditionSlug) : undefined;
  }

  private pagesFor(edition: BookLanguageVariant): Observable<ChapterPage[]> {
    const slug = edition.editionSlug;
    const cached = this.levelPages.get(slug);
    if (cached) return cached;
    const pages = this.readService.loadText({slug}).pipe(
      map(response => {
        if (!response.body) throw new Error('Missing text');
        return splitBookChapters(this.readerDom.decode(response.body), edition.language);
      }),
      shareReplay({bufferSize: 1, refCount: true}),
    );
    this.levelPages.set(slug, pages);
    return pages;
  }

  private toggleParagraph(target: Element): void {
    const block = target.closest<HTMLElement>('[data-group]');
    const button = block?.querySelector<HTMLButtonElement>('.paragraph-level');
    const source = this.paragraphSource;
    if (!block || !button || button.disabled || !source) return;
    this.levelMessage = '';
    this.closeGloss(false);
    this.clearSelection();
    if (this.paragraphOriginal.restore(block, source.cefrLevel ?? '↔')) return;
    const key = this.currentKey;
    button.disabled = true;
    const unavailable = () => {
      if (!block.isConnected) return;
      this.levelMessage = $localize`The original paragraph isn’t available.`;
      this.cdRef.markForCheck();
    };
    this.pagesFor(source).pipe(takeUntil(this.destroy$), finalize(() => button.disabled = false)).subscribe({
      next: pages => {
        const page = pages.find(item => item.key === key);
        if (!page || !this.paragraphOriginal.show(block, page.html, this.bookLevel ?? '↔')) unavailable();
      },
      error: unavailable,
    });
  }

  protected changeLevel(select: HTMLSelectElement): void {
    const next = this.levels.find(item => item.editionSlug === select.value);
    select.value = this.bookSlug ?? '';
    if (!next || next.id === this.bookId) return;
    const key = this.currentKey;
    const slug = next.editionSlug;
    const companion = this.companionSlug;
    this.levelRequest?.unsubscribe();
    this.levelMessage = '';
    this.levelBusy = true;
    // Prepare the next edition while the current chapter stays readable. Only a ready
    // chapter changes the address, so the route can render synchronously in the same view.
    this.levelRequest = forkJoin({
      book: this.readService.getPublicBook(slug),
      chapters: this.readService.getChapters({slug}),
      pages: this.pagesFor(next),
      parallel: companion ? this.readService.getPublicParallelText(slug, companion).pipe(
        map(response => response.body ? this.readerDom.decode(response.body) : null),
      ) : of(null),
    }).pipe(takeUntil(this.destroy$), finalize(() => {
      this.levelBusy = false;
      this.cdRef.markForCheck();
    })).subscribe({
      next: ready => {
        if (this.currentKey !== key || companion !== this.companionSlug) return;
        if (!ready.chapters.some(chapter => chapter.sequence === key) || !ready.pages.some(page => page.key === key)) {
          this.levelMessage = $localize`This chapter isn’t available at that level yet.`;
          return;
        }
        const wrapper = this.readerContentWrapperRef?.nativeElement;
        const content = this.readerContentRef?.nativeElement;
        if (!wrapper || !content) return;
        this.levelTarget = {...ready, slug, key, place: levelPlace(wrapper, content)};
        void this.router.navigate(['/books', slug, String(key)], {queryParams: this.chapterQuery, replaceUrl: true});
      },
      error: () => this.levelMessage = $localize`Could not open this level. Try again.`,
    });
  }

  protected swapEditions(): void {
    if (!this.readingLanguage || !this.companionSlug || !this.bookSlug) return;
    void this.router.navigate(['/books', this.companionSlug, String(this.currentKey)], {
      queryParams: {parallel: this.bookSlug},
    });
  }

  protected get companionWords(): string {
    const edition = this.companionEdition;
    return edition ? `${this.languageNames.getLanguageName(edition.language)}, ${this.editionKind(edition)}` : '';
  }

  /** The picker's companion line (L5): language and level, then the kind. */
  /** "Companion: English, on demand", for the bar button's tooltip and name (L10). */
  protected get companionButtonLabel(): string | null {
    const edition = this.companionEdition;
    if (!this.isParallelViewActive || !edition) return null;
    const language = this.languageNames.getLanguageName(edition.language);
    return $localize`Companion: ${language}:language:, ${this.modeLabel.toLocaleLowerCase()}:mode:`;
  }

  protected get companionLine(): string {
    const edition = this.companionEdition;
    if (!edition) return '';
    const name = [this.languageNames.getLanguageName(edition.language), edition.cefrLevel].filter(Boolean).join(' ');
    return $localize`Companion: ${name}:companion:, ${this.editionKind(edition)}:kind:`;
  }

  protected get modeLabel(): string {
    return parallelModeLabel(this.effectiveMode);
  }

  /** The edition's kind in words; an indirect translation says what it translates. */
  protected editionKind(edition: BookLanguageVariant): string {
    if (this.isOtherEditionTranslation(edition)) return $localize`translation of the original`;
    if (edition.editionType === 'adaptation' && edition.literaryRegister === 'lightly modernised') return $localize`lightly modernised original`;
    switch (edition.editionType) {
      case 'machine_translation': return $localize`machine translation`;
      case 'human_translation': return $localize`translation`;
      case 'adaptation': return $localize`adaptation`;
      case 'original': return $localize`original`;
      default: return $localize`edition`;
    }
  }

  /** The phone sheet's edition rows (L7): the open one first, then the rest the menu would list. */
  protected get companionRows(): CompanionRow[] {
    const current = this.companionEdition;
    const rows = [...(current ? [current] : []), ...this.availableEditions];
    return rows.map(edition => ({
      slug: edition.editionSlug,
      name: [this.languageNames.getLanguageName(edition.language), edition.cefrLevel].filter(Boolean).join(' · '),
      kind: this.editionKind(edition),
      code: edition.language,
      selected: edition.editionSlug === this.companionSlug,
    }));
  }

  protected closeReaderMenus(): void {
    this.companionNavigationDropdown?.toggle(false);
    this.closeParallelSettings();
  }

  get availableEditions(): BookLanguageVariant[] {
    return this.parallelVersions.filter(edition => edition.editionSlug !== this.companionSlug
      && (this.includeOtherEditionTranslations || !this.isOtherEditionTranslation(edition)));
  }

  isOtherEditionTranslation(edition: BookLanguageVariant): boolean {
    return this.primaryEdition?.editionType === 'adaptation'
      && ['machine_translation', 'human_translation'].includes(edition.editionType ?? '')
      && !!edition.sourceEditionSlug && edition.sourceEditionSlug !== this.primaryEdition.editionSlug;
  }

  get hasOtherEditionTranslations(): boolean {
    return this.parallelVersions.some(edition => this.isOtherEditionTranslation(edition));
  }

  toggleOtherEditionTranslations(): void {
    this.includeOtherEditionTranslations = !this.includeOtherEditionTranslations;
    const selected = this.parallelVersions.find(edition => edition.editionSlug === this.companionSlug);
    if (!this.includeOtherEditionTranslations && selected && this.isOtherEditionTranslation(selected)) {
      this.selectOption(null);
    }
  }

  editionLabel(edition: BookLanguageVariant): string {
    const kind = this.editionKind(edition);
    const origin = this.isOtherEditionTranslation(edition) ? ' · based on another edition, not this adaptation' : '';
    return `${edition.language} · ${edition.cefrLevel ?? 'level pending'} · ${kind}${origin}`;
  }

  get companionLabel(): string {
    const edition = this.parallelVersions.find(item => item.editionSlug === this.companionSlug);
    return edition ? this.editionLabel(edition) : '';
  }

  private parallelLoadSubscription: Subscription | null = null;

  private clearScheduledWork(): void {
    if (this.scrollFlagTimeoutId !== null) {
      clearTimeout(this.scrollFlagTimeoutId);
      this.scrollFlagTimeoutId = null;
    }
  }

  selectOption(editionSlug: string | null): void {
    const edition = this.parallelVersions.find(item => item.editionSlug === editionSlug);
    const langCode = edition?.language ?? null;
    if (editionSlug !== null && editionSlug === this.companionSlug) return;
    if (this.wordCard?.language && this.wordCard.language !== this.cardLanguage) this.closeRail();

    this.parallelLoadSubscription?.unsubscribe();
    this.parallelError = null;
    this.fluentLangCode = langCode;
    this.companionSlug = edition?.editionSlug ?? null;

    if (langCode && this.bookSlug) {
      this.isParallelViewActive = false;
      this.isLoadingParallel = true;
      this.errorMessage = null;
      this.cdRef.markForCheck();

      this.parallelLoadSubscription = this.readService.getPublicParallelText(this.bookSlug, this.companionSlug!).pipe(
        takeUntil(this.destroy$),
        finalize(() => {
          this.isLoadingParallel = false;
          this.cdRef.markForCheck();
        }),
        catchError(error => {
          this.handleLoadError('parallel', isUnavailableInCountry(error)
            ? $localize`It isn’t available in your country.`
            : getErrorMessage(error, $localize`Unknown error fetching parallel content.`));
          this.revertToBaseContent();
          return EMPTY;
        })
      ).subscribe({
        next: (response) => {
          if (response.status === 200 && response.body) {
            try {
              const html = this.readerDom.decode(response.body);
              this.setCompanionChapters(html);
              this.isParallelViewActive = true;
              this.errorMessage = null;
              // The same place in the same chapter, now in the pair.
              this.pendingWithin = this.currentScrollPercentage / 100;
              this.applyChapter();
            } catch (e) {
              this.handleLoadError('parallel', $localize`Failed to decode parallel content: ${e instanceof Error ? e.message : String(e)}:reason:`);
              this.revertToBaseContent();
            }
          } else {
            this.handleLoadError('parallel', $localize`Failed to load parallel content. Status: ${response.status}:status:`);
            this.revertToBaseContent();
          }
          this.cdRef.markForCheck();
        },
        error: (err) => {
          logger.error("Unexpected error in parallel load subscription:", err);
          this.handleLoadError('parallel', $localize`An unexpected error occurred during parallel load.`);
          this.revertToBaseContent();
          this.cdRef.markForCheck();
        }
      });
    } else {
      this.revertToBaseContent();
      if (this.isLoadingParallel) {
        this.isLoadingParallel = false;
        this.cdRef.markForCheck();
      }
    }
  }

  /** The picker's pairs switch (L8): the page behind it repaints at once; a member's choice is kept on the account. */
  protected toggleShowPairs(): void {
    this.showPairs = !this.showPairs;
    this.cdRef.markForCheck();
    const user = this.userInfoService.currentUserInfo;
    if (!user) return;
    const uiPreferences = structuredClone(user.uiPreferences);
    uiPreferences.reader.showPairs = this.showPairs;
    this.userInfoService.updateUserInfo({uiPreferences});
    this.profileSettings.saveUiPreferences(uiPreferences).subscribe({
      error: (error: unknown) => logger.warn('Could not save the sentence-pairs preference', error),
    });
  }

  protected toggleParallelSettings(): void {
    this.parallelSettingsOpen = !this.parallelSettingsOpen;
    if (this.parallelSettingsOpen) this.settingsPanelRight = this.rightOverCompanionButton();
    if (this.parallelSettingsOpen && this.isNarrow) this.contentsOpen = false;
    if (this.parallelSettingsOpen) this.appearanceOpen = false;
    this.cdRef.markForCheck();
  }

  /** The offset that lines the picker's right edge up with the button's, kept on screen. */
  private rightOverCompanionButton(): number | null {
    const button = this.companionButton?.nativeElement;
    const frame = button?.closest<HTMLElement>('.pagination-controls')?.offsetParent;
    if (!button || !frame) return null;
    const bounds = frame.getBoundingClientRect();
    const pickerWidth = Math.min(window.innerWidth * .92, 560);
    return Math.max(8, Math.min(bounds.right - button.getBoundingClientRect().right, bounds.width - pickerWidth - 8));
  }

  protected toggleAppearance(): void {
    this.appearanceOpen = !this.appearanceOpen;
    if (this.appearanceOpen) {
      // One panel at a time: on a phone the picker and the contents are sheets in the same place.
      this.parallelSettingsOpen = false;
      if (this.isNarrow) this.contentsOpen = false;
    }
    this.cdRef.markForCheck();
  }

  protected closeAppearance(): void {
    if (!this.appearanceOpen) return;
    this.appearanceOpen = false;
    this.cdRef.markForCheck();
  }

  protected closeParallelSettings(): void {
    if (!this.parallelSettingsOpen) return;
    this.parallelSettingsOpen = false;
    this.cdRef.markForCheck();
  }
}

/** The sentence a word was met in: the paragraph cut at the sentence ends on either side of the hit. */
/**
 * The word a reader note's phrase can be looked up as: the phrase itself when it is one word, or
 * one word after an English article ("a magistrate" → "magistrate"). Longer phrases have none.
 */
export function glossHeadword(quote: string): string | null {
  const word = quote.trim().replace(/^(?:a|an|the)\s+/i, '').replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '');
  return /^\p{L}+(?:['’-]\p{L}+)*$/u.test(word) ? word : null;
}

/**
 * The other pieces of a marked word's expression, with the word itself, when other words come between them
 * ("turned the job down"). The backend numbers such pieces within their paragraph (`data-sense-unit`).
 */
export function expressionPieces(mark: HTMLElement): HTMLElement[] {
  const unit = mark.dataset['senseUnit'];
  const block = unit ? mark.closest('p, h2, h3, li, blockquote') : null;
  if (!block) return [];
  const pieces = Array.from(block.querySelectorAll<HTMLElement>('[data-sense-unit]'))
    .filter(piece => piece.dataset['senseUnit'] === unit && piece.dataset['senseId'] === mark.dataset['senseId']);
  return pieces.length > 1 ? pieces : [];
}

/** Where the pieces of an expression stand in the quoted sentence, given where they and the tapped word stand in the paragraph. */
export function contextMarks(place: {context: string; wordStart?: number}, tapped: number | undefined,
                             pieces: {index?: number; length: number}[]): ContextMark[] | undefined {
  if (place.wordStart === undefined || tapped === undefined || pieces.length < 2) return undefined;
  const start = tapped - Array.from(place.context).slice(0, place.wordStart).join('').length;
  const marks = pieces.filter((piece): piece is {index: number; length: number} => piece.index !== undefined)
    .map(piece => ({start: piece.index - start, length: piece.length}))
    .filter(mark => mark.start >= 0 && mark.start + mark.length <= place.context.length);
  return marks.length > 1 ? marks : undefined;
}
