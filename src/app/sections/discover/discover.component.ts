import {DefinitionTranslationComponent} from './definition-translation.component';
import {GrammarNoteComponent} from './grammar-note.component';
import {ChatShareService} from '../social/share/chat-share.service';
import {SharedLinkService} from '../shared-link/shared-link.service';
import {ContextPreviewComponent} from '../../shared/context-preview.component';
import {EncountersService} from '../../shared/word-history/encounters.service';
import {WordHistoryComponent} from '../../shared/word-history/word-history.component';
import {NgTemplateOutlet} from '@angular/common';
import {AffixGuideComponent} from './affix-guide.component';
import {affixQuery} from './affixes';
import {ChangeDetectorRef, Component, DestroyRef, ElementRef, Injector, HostListener, Input, LOCALE_ID, OnInit, signal, ViewChild, afterNextRender, inject, ChangeDetectionStrategy} from '@angular/core';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {EmblemComponent} from '../../shared/emblem/emblem.component';
import {
  EMPTY, Observable, Subject, Subscription, catchError, combineLatest, fromEvent, startWith, timer, distinctUntilChanged, finalize, forkJoin, of,
  switchMap, throwError,
} from 'rxjs';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {PronunciationPlayer} from './pronunciation-player';
import {PronunciationSpeakerComponent} from './pronunciation-speaker.component';
import {LanguageCode} from '../../models/language.enum';
import {translationLine} from './translation-line';
import {ContextMark, contextMarks} from '../../shared/context-preview';
import {MeaningModeComponent} from './meaning-mode.component';
import {MeaningView} from './meaning-view';
import {MeaningViewComponent} from './meaning-view.component';
import {CardDto} from '../../models/card.model';
import {CardService} from '../../services/card.service';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {UserInfoService} from '../../services/user-info.service';
import {ReturnPathService} from '../../services/return-path.service';
import {WordContextMenuComponent} from './word-context-menu.component';
import {WordContextActionComponent} from './word-context-action.component';
import {getErrorMessage, httpStatus} from '../../shared/http-error';
import {environment} from '../../../environments/environment';
import {CHROME_STORE_URL, hasAlmoniumExtension} from '../../shared/store-links';
import {varietyLabel} from '../../shared/language-varieties';
import {
  DiscoverHomophone, DiscoverLookup, DiscoverPronunciation, DiscoverSense, DiscoverService, DiscoverSuggestion, entryBeingWritten,
} from './discover.service';
import {BreakdownNoteKind, BreakdownSentence, DiscoverBreakdown, DiscoverBreakdownService, PrivateText, readWordStart, SentencePart, splitSentences} from './discover-breakdown.service';
import {ComparedSound, WordComparisonComponent} from './comparison/word-comparison.component';
import {
  DiscoverTier, GUEST_CAP, GUEST_LANGUAGES, MEMBER_CAP, addRecent, alternativesOf, comparisonOf, forgetRecents, guessGuestLanguage, readRecents,
  rememberGuestLanguage, removeRecent, sizeOf, tierOf,
} from './discover-field';
import {frameParts} from './word-comparison';
import {readingLabel, LexemeFacts, SenseFacts, citedParts, languageName, lexemeFacts, partOfSpeechLabel, senseFacts} from './entry-shape';
import {choosePlainLetters, leadsWithTranscription, plainLettersChosen} from './said';
import {SIGNATURE_LETTERS, ringFor} from './letter-ring';
import {PronunciationCell, PronunciationTable, numberRanges, pronunciationTable, speakerKey} from './pronunciation-table';
import {EntryReportComponent} from './report/entry-report.component';
import {SyllablesComponent} from './syllables.component';
import {EntryDraftComponent} from './entry-draft.component';
import {EntryReport} from './report/entry-report.service';
import {dictionaryPath, shareLink, shareUrl} from './entry-share';
import {AnalyticsService} from '../../services/analytics/analytics.service';
import {ShownBookExample, shownBookExample} from './book-examples';
import {SENSES_SHOWN, SenseGroup, SenseRow, cardFor, frequencyBand, frequencyBars, groupSenses, keptCard, hiddenCounts, toGroups} from './word-sheet';

/** The letter ring on offer: the position of the letter just typed, its ring, and which of it is in the text. */
interface LetterChip {
  position: number;
  ring: string[];
  index: number;
}

/** What to ask the lexicon for: a prefix in a language, glossed in another. Null asks for nothing. */
type SuggestionQuery = {prefix: string; language: LanguageCode; glossLanguage: LanguageCode} | null;

/** The article a German noun is shown with in the suggestion rows. */
const GERMAN_ARTICLES: Record<string, string> = {Masc: 'der', Fem: 'die', Neut: 'das'};

export {ENTRY_HOLD_SECONDS, ENTRY_WAIT_MS, ENTRY_UNHELD_PAUSE_MS, ENTRY_FAILED_PAUSE_MS} from './entry-progress';
import {entryProgressLabel, followEntry} from './entry-progress';

interface WordTarget {
  entry: string;
  language: LanguageCode;
  wordStart?: number;
  exhausted?: boolean;
  resolved?: boolean;
  senseId?: string;
  unit?: SentencePart['unit'];
  phrase?: DiscoverLookup;
}

@Component({
  selector: 'app-discover',
  providers: [PronunciationPlayer],
  imports: [DefinitionTranslationComponent, GrammarNoteComponent, ContextPreviewComponent, WordHistoryComponent, MeaningModeComponent, WordContextActionComponent, WordContextMenuComponent, PronunciationSpeakerComponent, MeaningViewComponent, AffixGuideComponent, NgTemplateOutlet, RouterLink, EmblemComponent, EntryReportComponent, WordComparisonComponent, EntryDraftComponent, SyllablesComponent],
  templateUrl: './discover.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./discover.component.less'],
})
export class DiscoverComponent implements OnInit {
  protected readonly chatShare = inject(ChatShareService);
  /** A second parent of the same phrase owns a sheet, without its own search or route subscription. */
  @Input() additionalEntry?: DiscoverLookup;
  @Input() titleId = 'entry-title';

  protected readonly readingLabel = readingLabel;
  protected readonly chromeStoreUrl = signal('');
  private readonly encounters = inject(EncountersService);
  private readonly discoverService = inject(DiscoverService);
  private readonly breakdownService = inject(DiscoverBreakdownService);
  private readonly cardService = inject(CardService);
  private readonly analytics = inject(AnalyticsService);
  private readonly languageService = inject(TargetLanguageDropdownService);
  private readonly userInfoService = inject(UserInfoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly returnPath = inject(ReturnPathService);
  private readonly locale = inject(LOCALE_ID);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changes = inject(ChangeDetectorRef);

  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected focusedGroup: number | null = null;

  @ViewChild('field') private field?: ElementRef<HTMLTextAreaElement>;
  @ViewChild('mark') private mark?: ElementRef<HTMLSpanElement>;
  @ViewChild('mirror') private mirror?: ElementRef<HTMLDivElement>;
  @ViewChild('recentRow') private recentRow?: ElementRef<HTMLElement>;

  protected searchText = '';

  private get command(): RegExpExecArray | null {
    return /^\/([a-z]{1,3})(?:\s+|$)/i.exec(this.searchText);
  }

  private get commandLanguage(): LanguageCode | undefined {
    const code = this.command?.[1].toUpperCase();
    return code && Object.hasOwn(LanguageCode, code) ? code as LanguageCode : undefined;
  }

  protected get queryText(): string {
    const prefix = this.command;
    return prefix ? this.searchText.slice(prefix[0].length) : this.searchText;
  }

  protected get unknownLanguage(): string | null {
    const prefix = this.command;
    return prefix && !this.commandLanguage && (prefix[1].length >= 2 || prefix[0].trimEnd() !== prefix[0]) ? prefix[1] : null;
  }
  /** The sentence a looked-up word came from; kept with the word when it is kept. */
  protected context = '';
  protected wordTarget?: WordTarget;
  protected affix: string | null = null;
  protected lookup: DiscoverLookup | null = null;
  /** The two sheets of "affect vs effect", shown as one table in place of a sheet. */
  protected comparison: [DiscoverLookup, DiscoverLookup] | null = null;
  /** `DiscoverSense.index` of the first word's meaning a comparison starts from, when a sense's own link opened it. */
  protected comparisonSense: number | null = null;
  /** True while the two entries of a comparison are being fetched, which the loading line says. */
  protected comparing = false;
  protected meanings?: MeaningView;
  protected sheetNumbers = new Map<number, number>();
  /** The sheet's senses in display order; `selectedRow` indexes it. */
  protected senseRows: SenseRow[] = [];
  protected pronunciationTable: PronunciationTable = {columns: [], rows: []};
  /** The sense under the pointer, which lights its column as selecting it does (design 7a). */
  protected hoveredSense: number | null = null;
  /** The reading under the pointer or focus, which lights the senses that take it (design 7b). */
  protected hoveredReading: DiscoverPronunciation | null = null;
  /** On a phone only the learner's accent is open; the others fold into one line until it is tapped (design 7c). */
  protected otherAccentsOpen = false;
  /** Where the language does not lead with its transcription (Ukrainian, Spanish), the reader opened it. */
  protected transcriptionOpen = false;
  /** The reader asked for transcriptions in plain letters (shih-BOO-kuh); remembered on the device. */
  protected plainLetters = plainLettersChosen();
  protected senseGroups: SenseGroup[] = [];
  /** What each sense says besides its meaning, by `DiscoverSense.index`, and each word, by `DiscoverLexeme.index`. */
  protected senseFacts = new Map<number, SenseFacts>();
  protected lexemeFacts = new Map<number, LexemeFacts>();
  /** A sense's collocations are cut to this many until it is the selected one. */
  protected readonly collocationsShown = 3;
  protected selectedRow = 0;
  protected expanded = false;
  /** The card each kept sense became, by sense index, so that Kept can take it back. */
  protected keptCards = new Map<number, CardDto>();
  protected keeping = new Set<number>();
  /** Sentences from the library's books under the senses they show, by `DiscoverSense.key`; empty until they arrive. */
  protected bookExamples = new Map<string, ShownBookExample[]>();
  /** The senses whose book sentences after the first have been opened. */
  protected moreFromBooks = new Set<string>();
  private bookExamplesAsk?: Subscription;
  protected keepError = '';
  /** The report panel that is open: under the word (`word`) or under the sense with this index. */
  protected reporting: 'word' | number | null = null;
  /** The panel's target, made once when it opens so the panel keeps one object. */
  protected reportTarget: Omit<EntryReport, 'reason' | 'comment'> | null = null;
  protected reportSubject = '';
  protected readonly reportLabel = $localize`Report a problem`;
  /** The share button that has just been used, and how it went; the note beside it goes away by itself. */
  protected shared: {at: 'word' | 'card' | number; note: string; copied: boolean} | null = null;
  private sharedTimer?: ReturnType<typeof setTimeout>;
  protected readonly player = inject(PronunciationPlayer);
  protected loading = false;
  /** The asking how far an entry being written has come; unsubscribing stops it and drops the question in flight. */
  private waiting: Subscription | null = null;
  protected errorMessage = '';
  protected currentLanguage = LanguageCode.EN;
  private preferredLanguage = LanguageCode.EN;
  private sourceLanguage: LanguageCode | null = null;
  private routePathLanguage: string | null = null;
  private routeQueryLanguage: string | null = null;
  private syncingUrl = false;
  protected guestLanguage = LanguageCode.EN;
  protected sourceBook = '';
  protected sourceBookTitle = '';
  /** The chapter sequence, when known: "Back to book" then returns to that chapter's page. */
  protected sourceChapter = '';
  protected sourceChapterTitle = '';

  protected focused = false;
  protected menuOpen = false;
  protected scrolled = false;
  protected chip: LetterChip | null = null;
  protected chipX = 0;
  protected chipY = 0;
  protected recents: string[] = [];
  protected breakdown: DiscoverBreakdown | null = null;
  protected showBreakdown = false;
  protected entryJumpAt?: BreakdownSentence | SentencePart;
  protected breakdownDefinitions = true;
  protected breakdownLines: Map<string, string> | null = null;
  protected translationsPending = false;
  protected translationsFailed = false;
  private translationRequest?: Subscription;
  private resolving?: Subscription;
  private wordLookup?: Subscription;
  protected breakingDown = false;
  protected findingMeaning = false;
  protected readonly translationLine = translationLine;
  protected contextMarks?: ContextMark[];

  protected activeToken(sentence: string, start: number): boolean {
    if (this.context !== sentence) return false;
    const parts = !this.loading && (this.wordTarget?.phrase ?? this.lookup)?.contextParts;
    return parts && parts.length ? parts.some(([a, b]) => a <= start && start < b) : this.wordTarget?.wordStart === start;
  }
  /** The language the field was set to before a breakdown found the text plainly in another. */
  protected correctedFrom: LanguageCode | null = null;
  protected privateText: PrivateText | null = null;
  protected savingText = false;
  private layoutFrame = 0;
  protected readonly availabilityLabels: Record<DiscoverSuggestion['availability'], string> = {
    SERVED_BY_LEXICON: $localize`Entry available`,
    APPROVED_UNWRITTEN: $localize`Written on lookup`,
    INDEX_NOT_APPROVED: $localize`Spelling only`,
  };
  protected suggestions: DiscoverSuggestion[] = [];
  /** The row ↑↓ is on; -1 while the text as typed is what ↵ will look up. */
  protected activeSuggestion = -1;
  private readonly suggestionQueries = new Subject<SuggestionQuery>();

  protected readonly guestLanguages = GUEST_LANGUAGES;
  protected readonly noteLabels: Record<BreakdownNoteKind, string> = {
    tense: $localize`Tense`,
    case: $localize`Case`,
    idiom: $localize`Idiom`,
    order: $localize`Word order`,
  };
  protected get signedIn(): boolean {
    return this.userInfoService.currentUserInfo !== null;
  }

  /** Members listen in the navbar's language; guests in the one at the start of the line. */
  protected get fieldLanguage(): LanguageCode {
    return this.commandLanguage ?? this.defaultFieldLanguage;
  }

  private get defaultFieldLanguage(): LanguageCode {
    return this.signedIn ? this.currentLanguage : this.guestLanguage;
  }

  protected get cap(): number {
    return this.signedIn ? MEMBER_CAP : GUEST_CAP;
  }

  protected get tier(): DiscoverTier {
    return tierOf(this.queryText, this.cap);
  }

  /** What ↵ will do, said before it is pressed. */
  protected get actionLabel(): string {
    const spelling = this.queryText.trim().replace(/\s+/g, ' ').normalize().toLowerCase();
    if (this.lookup?.senses.length && this.lookup.entry.normalize().toLowerCase() === spelling) return $localize`Look up`;
    if (this.suggestions.some(row => row.headword.normalize().toLowerCase() === spelling)) return $localize`Look up`;
    switch (this.tier) {
      case 'word': return $localize`Look up`;
      case 'compare': return $localize`Compare`;
      case 'sentence':
      case 'passage': return $localize`Break down`;
      case 'over': return this.signedIn ? $localize`Open in the reader` : $localize`Sign in for longer text`;
      default: return '';
    }
  }

  protected get textSize(): string {
    return sizeOf(this.searchText);
  }

  protected get showCount(): boolean {
    return this.queryText.length >= this.cap * 0.8;
  }

  protected get count(): string {
    return `${this.queryText.length.toLocaleString(this.locale)} / ${this.cap.toLocaleString(this.locale)}`;
  }

  protected get showRecents(): boolean {
    return !this.searchText && this.recents.length > 0;
  }

  protected get showSuggestions(): boolean {
    return this.suggestions.length > 0;
  }

  /** Nothing below the line yet: the line sits lower on the page, as the page's only object. */
  protected get atRest(): boolean {
    return !this.affix && !this.lookup && !this.comparison && !this.breakdown && !this.privateText && !this.loading && !this.breakingDown && !this.errorMessage;
  }

  /** The public page names the exact headword, even when the lookup was an inflected form. */
  protected get dictionaryPage(): string | null {
    const sense = this.selectedSense;
    return sense?.key && this.lookup ? dictionaryPath(this.lookup.language, sense.headword) : null;
  }

  protected get selectedSense(): DiscoverSense | null {
    return this.senseRows[this.selectedRow]?.sense ?? null;
  }

  protected showDefinitions(definitions: boolean): void {
    if (!this.meanings || this.meanings.definitions === definitions) return;
    if (!definitions && this.lookup) this.observe(this.lookup, 'TRANSLATED');
    this.meanings.definitions = definitions;
    if (typeof this.reporting === 'number') this.closeReport();
  }

  protected openSense(sense: DiscoverSense): void {
    this.showDefinitions(true);
    this.selectedRow = this.sheetNumbers.get(sense.index)! - 1;
    if (!this.expanded && this.selectedRow >= SENSES_SHOWN) this.toggleMore();
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>('.sense.selected')?.focus(), {injector: this.injector});
  }

  protected get hiddenRows(): SenseRow[] {
    return this.senseRows.slice(SENSES_SHOWN);
  }

  protected get moreLabel(): string {
    return this.expanded ? $localize`Fewer senses` : $localize`Show ${this.hiddenRows.length}:count: more`;
  }

  /** "4 adjective · 1 adverb": what the hidden rows hold, beside "Show N more". */
  protected get moreHint(): string {
    if (this.expanded) return '';
    return hiddenCounts(this.hiddenRows).map(({partOfSpeech, count}) => `${count} ${this.partOfSpeechLabel(partOfSpeech)}`).join(' · ');
  }

  protected get frequencyBarCount(): number {
    return this.lookup?.frequency ? frequencyBars(this.lookup.frequency.score) : 0;
  }

  /** The band in a word, from the same thresholds the server names its bands by. */
  protected get frequencyBand(): string {
    return frequencyBand(this.lookup?.frequency?.score ?? 0);
  }

  /** The score, the corpus and the dictionary behind the sheet, which the mark keeps out of sight. */
  protected get frequencyTitle(): string {
    const frequency = this.lookup?.frequency;
    const parts = frequency ? [$localize`Relative corpus score ${frequency.score}:score:`, frequency.provenance] : [];
    if (this.lookup?.provider) parts.push($localize`Dictionary: ${this.lookup.provider}:provider:`);
    return parts.join(' · ');
  }

  /** The server's order, except that the variety this learner chose for the language comes first. */
  protected get pronunciations(): DiscoverPronunciation[] {
    const pronunciations = this.lookup?.pronunciations ?? [];
    const preferred = this.preferredVariety()?.toLowerCase();
    if (!preferred) return pronunciations;
    const isPreferred = (pronunciation: DiscoverPronunciation) => pronunciation.variety.toLowerCase() === preferred;
    return [...pronunciations].sort((a, b) => Number(isPreferred(b)) - Number(isPreferred(a)));
  }

  ngOnInit(): void {
    if (this.additionalEntry) {
      this.showLookup(this.additionalEntry);
      return;
    }
    if (environment.showExtensionInDiscover) {
      // Recheck when the reader comes back from the store.
      fromEvent(window, 'focus').pipe(
        startWith(null),
        switchMap(() => hasAlmoniumExtension(environment.unpackedExtensionId)),
        takeUntilDestroyed(this.destroyRef),
      ).subscribe(installed => this.chromeStoreUrl.set(installed ? '' : CHROME_STORE_URL));
    }
    this.suggestionQueries.pipe(
      distinctUntilChanged((a, b) => a?.prefix === b?.prefix && a?.language === b?.language && a?.glossLanguage === b?.glossLanguage),
      switchMap(query => query
        ? timer(120).pipe(
          switchMap(() => this.discoverService.suggest(query.prefix, query.language, query.glossLanguage)), catchError(() => of([])))
        : of([])),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(suggestions => {
      this.suggestions = suggestions;
      this.activeSuggestion = -1;
    });
    let initializedPreferred = false;
    this.languageService.currentLanguage$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(language => {
      const next = language || LanguageCode.EN;
      const changed = initializedPreferred && next !== this.preferredLanguage;
      initializedPreferred = true;
      this.preferredLanguage = next;
      if (changed) {
        this.affix = null;
        this.sourceLanguage = null;
        this.syncLanguageUrl(next);
      }
      this.currentLanguage = this.sourceLanguage ?? this.preferredLanguage;
      this.recents = readRecents(this.defaultFieldLanguage);
      this.chip = null;
      this.requestSuggestions();
    });
    combineLatest([this.route.paramMap, this.route.queryParamMap]).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(([path, params]) => {
      if (this.syncingUrl) return;
      this.routePathLanguage = path.get('language');
      this.routeQueryLanguage = params.get('language');
      this.searchText = params.get('text') ?? '';
      this.context = params.get('context') ?? '';
      this.comparisonSense = /^\d{1,4}$/.test(params.get('sense') ?? '') ? Number(params.get('sense')) : null;
      const language = (this.routePathLanguage ?? this.routeQueryLanguage)?.toUpperCase();
      this.sourceLanguage = Object.values(LanguageCode).includes(language as LanguageCode) ? language as LanguageCode : null;
      if (this.sourceLanguage && this.sourceLanguage !== this.preferredLanguage
        && this.userInfoService.currentUserInfo?.activeTargetLangs.includes(this.sourceLanguage)) {
        this.preferredLanguage = this.sourceLanguage;
        this.languageService.setCurrentLanguage(this.sourceLanguage);
      }
      this.currentLanguage = this.sourceLanguage ?? this.preferredLanguage;
      this.guestLanguage = guessGuestLanguage(this.sourceLanguage, typeof navigator === 'undefined' ? [] : navigator.languages ?? []);
      this.recents = readRecents(this.defaultFieldLanguage);
      const book = params.get('book') ?? '';
      this.sourceBook = /^[a-zA-Z0-9_-]{1,200}$/.test(book) ? book : '';
      this.sourceBookTitle = (params.get('bookTitle') ?? this.sourceBook).slice(0, 200);
      this.sourceChapterTitle = (params.get('chapterTitle') ?? params.get('chapter') ?? '').slice(0, 200);
      this.sourceChapter = /^\d{1,4}$/.test(params.get('chapter') ?? '') ? params.get('chapter')! : '';
      if (this.context) {
        this.showBreakdown = false;
        const passage = params.get('passage') ?? '';
        const sentences = passage && passage.length <= MEMBER_CAP ? splitSentences(passage) : [];
        this.breakdown = sentences.includes(this.context)
          ? {language: this.fieldLanguage, unresolvedText: passage, sentences: sentences.map(text => ({text, translation: null, notes: []}))}
          : {language: this.fieldLanguage, sentences: [{text: this.context, translation: null, notes: []}]};
      }
      const target = params.get('lexeme');
      const senseId = params.get('senseId');
      if (this.context && this.queryText && !this.unknownLanguage) {
        this.lookupWord(this.queryText, this.context, this.fieldLanguage, {
          wordStart: readWordStart(params.get('wordStart'), this.context, this.queryText),
          senseId: senseId ?? undefined, resolved: !!senseId, selectedSense: params.get('selectedSense') ?? undefined,
        });
      } else if (target && this.queryText && !this.unknownLanguage) this.lookupWord(this.queryText, '', this.fieldLanguage, {targetLexemeId: target});
      else if (this.searchText) this.submitSearch();
      else this.affix = null;
      this.scheduleLayout();
    });
  }

  constructor() {
    // The line is focused on arrival, once it is on the page.
    afterNextRender(() => {
      if (this.additionalEntry) return;
      this.focusField();
      this.scheduleLayout();
    });
  }

  /** "/" or ⌘K brings the line back from anywhere on the page; off the line, ↑↓, K and P work the sheet. */
  @HostListener('window:keydown', ['$event'])
  protected focusShortcut(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const editable = !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
    const owner = target?.closest?.('app-discover');
    if (!editable && (owner ? owner === this.host.nativeElement : !this.additionalEntry) && this.sheetShortcut(event)) return;
    if (this.additionalEntry) return;
    const slash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !editable;
    const commandK = (event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k';
    if (!slash && !commandK) return;
    event.preventDefault();
    this.focusField();
  }

  protected onInput(event: Event): void {
    const field = event.target as HTMLTextAreaElement;
    const value = field.value;
    const caret = field.selectionStart;
    const previous = this.searchText;
    this.chip = null;
    // Offer the ring only for a single letter just typed at the caret, not for pastes or deletions.
    if (value.length === previous.length + 1 && caret > 0 && field.selectionEnd === caret
      && value.slice(0, caret - 1) + value.slice(caret) === previous) {
      const ring = ringFor(this.fieldLanguage, value[caret - 1]);
      if (ring) this.chip = {position: caret - 1, ring, index: 0};
    }
    const previousLanguage = this.fieldLanguage;
    this.searchText = value;
    if (previousLanguage !== this.fieldLanguage) this.closeSuggestions();
    this.context = '';
    this.comparisonSense = null;
    this.requestSuggestions();
    this.scheduleLayout();
  }

  protected onKeydown(event: KeyboardEvent): void {
    const field = event.target as HTMLTextAreaElement;
    const chip = this.chip;
    const caretAfterChip = !!chip && field.selectionStart === chip.position + 1 && field.selectionEnd === field.selectionStart;
    if (event.key === 'ArrowUp' && chip && caretAfterChip) {
      event.preventDefault();
      this.applyChip((chip.index + 1) % chip.ring.length);
      return;
    }
    // Any other key keeps what is there; a typed letter offers its own ring from the input that follows.
    if (!['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(event.key)) this.chip = null;
    if (this.showSuggestions && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      // ↓ walks down the rows; ↑ walks back up and, past the first, returns to the text as typed.
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.activeSuggestion = Math.min(Math.max(this.activeSuggestion + step, -1), this.suggestions.length - 1);
    } else if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      const active = this.showSuggestions ? this.suggestions[this.activeSuggestion] : undefined;
      if (active) this.openSuggestion(active);
      else this.submitSearch();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (this.menuOpen) this.menuOpen = false;
      else if (this.searchText) this.clearField();
      else field.blur();
    } else if (event.key === 'ArrowDown' && !this.searchText && this.showRecents) {
      event.preventDefault();
      this.recentButtons()[0]?.focus();
    }
  }

  protected onRecentKeydown(event: KeyboardEvent): void {
    const buttons = this.recentButtons();
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      buttons[(index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length]?.focus();
    } else if (event.key === 'ArrowUp' || event.key === 'Escape') {
      event.preventDefault();
      this.focusField();
    }
  }

  /** Clicking or tapping a variant applies it, as ↑ would. */
  protected pickVariant(event: MouseEvent, index: number): void {
    event.preventDefault();
    this.applyChip(index);
  }

  protected onFieldScroll(field: HTMLTextAreaElement): void {
    this.scrolled = field.scrollTop > 0;
    if (this.chip) this.scheduleLayout();
  }

  protected toggleMenu(): void {
    this.menuOpen = !this.menuOpen;
  }

  protected pickGuestLanguage(language: LanguageCode): void {
    this.searchText = this.queryText;
    this.setGuestLanguage(language);
    this.menuOpen = false;
    this.focusField();
  }

  protected languageName(language: LanguageCode): string {
    return languageName(language, this.locale);
  }

  protected nativeName(language: LanguageCode): string {
    return languageName(language, language.toLowerCase());
  }

  protected letters(language: LanguageCode): string {
    return SIGNATURE_LETTERS[language] ?? '';
  }

  /** Forgets this language's recent lookups on this device, and hands the line back. */
  protected clearRecents(): void {
    this.recents = forgetRecents(this.fieldLanguage);
    this.focusField();
  }

  /** "die Ausgabe" for a German noun; the bare headword everywhere else. */
  protected suggestionLabel(suggestion: DiscoverSuggestion): string {
    const article = this.fieldLanguage === LanguageCode.DE && suggestion.partOfSpeech === 'NOUN'
      ? GERMAN_ARTICLES[suggestion.gender ?? ''] : undefined;
    return article ? `${article} ${suggestion.headword}` : suggestion.headword;
  }

  /** Puts the headword in the line and looks it up, as ↵ on its row does. */
  protected openSuggestion(suggestion: DiscoverSuggestion): void {
    this.resolving?.unsubscribe();
    this.searchText = (this.command?.[0] ?? '') + suggestion.headword;
    if (this.field) this.field.nativeElement.value = this.searchText;
    this.context = '';
    this.chip = null;
    this.menuOpen = false;
    this.closeSuggestions();
    this.breakdown = null;
    this.privateText = null;
    this.lookupWord(suggestion.headword, '', this.fieldLanguage);
    this.focusField();
    this.scheduleLayout();
  }

  protected openRecent(entry: string): void {
    this.searchText = entry;
    this.context = '';
    this.chip = null;
    this.submitSearch();
    this.focusField();
  }

  protected submitSearch(): void {
    const input = this.queryText.trim();
    if (!input || this.unknownLanguage) return;
    this.resolving?.unsubscribe();
    this.chip = null;
    this.menuOpen = false;
    this.closeSuggestions();
    this.affix = affixQuery(input, this.fieldLanguage);
    if (this.affix) {
      this.wordLookup?.unsubscribe();
      this.stopWaiting();
      this.player.stop();
      this.lookup = null;
      this.comparison = null;
      this.breakdown = null;
      this.privateText = null;
      this.context = '';
      this.errorMessage = '';
      return;
    }
    const tier = tierOf(input, this.cap);
    const language = this.fieldLanguage;
    // A complete sentence may also match a dictionary usage. Keep its words tappable.
    const sentence = tier === 'sentence' && /\s/u.test(input) && /[.!?…。！？]$/u.test(input);
    if (!sentence && input.length <= 200 && (tier === 'sentence' || tier === 'compare' || alternativesOf(input))) {
      this.resolving = this.discoverService.recognizes(input, language).pipe(
        // An indexed expression takes precedence, but a sentence can still open without the index.
        catchError((error: unknown) => tier === 'sentence' ? of(false) : throwError(() => error)),
        takeUntilDestroyed(this.destroyRef),
      )
        .subscribe({
          next: recognized => {
            if (this.queryText.trim() !== input || language !== this.fieldLanguage) return;
            if (recognized) {
              this.breakdown = null;
              this.privateText = null;
              this.lookupWord(input.replace(/\s+/g, ' '), this.context, language);
            } else this.submitByTier(input);
          },
          error: error => this.errorMessage = getErrorMessage(error, $localize`Could not check this expression. Please try again.`),
        });
      return;
    }
    this.submitByTier(input);
  }

  private submitByTier(input: string): void {
    switch (tierOf(input, this.cap)) {
      case 'word':
        if (!this.context) this.breakdown = null;
        this.privateText = null;
        if (!this.context && alternativesOf(input)) this.lookUpOrCompare(input.replace(/\s+/g, ' '), alternativesOf(input)!);
        else this.lookupWord(input.replace(/\s+/g, ' '), this.context, this.fieldLanguage);
        return;
      case 'compare':
        this.compareWords(comparisonOf(input)!);
        return;
      case 'sentence':
      case 'passage':
        this.breakDown(input);
        return;
      case 'over':
        if (this.signedIn) this.saveToReader(input);
        else void this.router.navigate(['/auth']);
        return;
    }
  }

  /** Opens a word of the breakdown, with its sentence attached as context. */
  protected openToken(token: string, sentence: string, wordStart: number): void {
    this.lookupWord(token, sentence, this.breakdown?.language ?? this.fieldLanguage, {wordStart});
  }

  protected setBreakdownMode(definitions: boolean): void {
    this.breakdownDefinitions = definitions;
    const passage = this.breakdown;
    if (definitions || !passage || this.breakdownLines || this.translationsPending) return;
    this.translationsFailed = false;
    this.translationsPending = true;
    this.translationRequest = this.breakdownService.translations(passage, this.translationLanguage(passage.language))
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.translationsPending = false))
      .subscribe({
        next: lines => this.breakdownLines = lines,
        error: () => this.translationsFailed = true,
      });
  }

  protected openPart(part: SentencePart, sentence: BreakdownSentence, fromRow = false): void {
    this.entryJumpAt = fromRow ? part : sentence;
    if (part.unit) this.lookupWord(part.unit.parts.length === 1 ? part.text : part.unit.headword || part.text, sentence.text, this.breakdown?.language ?? this.fieldLanguage,
      {senseId: part.unit.senseId, resolved: true, unit: part.unit,
        wordStart: part.unit.parts.length === 1 ? part.unit.parts[0][0] : undefined});
  }

  protected tokens(sentence: string) {
    // Capturing groups keep whitespace and punctuation between tappable words.
    let position = 0;
    return sentence.split(/([\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*)/u).map(text => {
      const start = position;
      position += Array.from(text).length;
      return {text, start};
    });
  }

  protected get phraseWords(): string[] {
    const marks = this.contextMarks;
    if (!marks || marks.length < 2) return [];
    return [...new Set(marks.map(m => this.context.slice(m.start, m.start + m.length)))];
  }

  protected wordAlone(word: string, target: WordTarget, phrase: DiscoverLookup): void {
    this.wordLookup?.unsubscribe();
    this.stopWaiting();
    this.errorMessage = '';
    this.loading = true;
    this.wordLookup = this.discoverService.lookup(word, target.language, this.translationLanguage(target.language), undefined, false)
      .pipe(finalize(() => this.loading = false), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: sheet => {
          this.wordTarget = {...target, phrase};
          this.showLookup(sheet);
        },
        error: error => this.errorMessage = getErrorMessage(error, $localize`Could not load the dictionary entry.`),
      });
  }

  protected backToPhrase(target: WordTarget, phrase: DiscoverLookup): void {
    this.wordTarget = {...target, phrase: undefined};
    this.showLookup(phrase, target.senseId);
  }

  protected get contextMatch(): DiscoverSense | undefined {
    if (this.wordTarget?.phrase) return undefined;
    if (this.lookup?.resolutionStatus === 'matched') return this.lookup.senses[0];
    const key = this.wordTarget?.senseId;
    return key ? this.lookup?.senses.find(sense => sense.key === key) : undefined;
  }

  protected signInForWord(target: WordTarget): void {
    const path = this.router.createUrlTree(['/discover', target.language.toLowerCase()], {
      queryParams: {
        text: target.entry, context: this.context, wordStart: target.wordStart,
        passage: this.breakdown && this.breakdown.sentences.length > 1 ? this.breakdown.unresolvedText : undefined,
        book: this.sourceBook || undefined, bookTitle: this.sourceBookTitle || undefined,
        chapter: this.sourceChapter || undefined, chapterTitle: this.sourceChapterTitle || undefined,
      },
    });
    this.returnPath.remember(this.router.serializeUrl(path));
    void this.router.navigate(['/auth'], {fragment: 'sign-in'});
  }

  protected resolveSelectedWord(target: WordTarget): void {
    this.wordLookup?.unsubscribe();
    this.stopWaiting();
    this.findingMeaning = true;
    this.errorMessage = '';
    this.wordLookup = this.discoverService.resolveWord(target.entry, target.language,
      this.translationLanguage(target.language), this.context, target.wordStart)
      .pipe(finalize(() => this.findingMeaning = false), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: lookup => this.showLookup(lookup),
        error: error => {
          if (httpStatus(error) === 403) this.wordTarget = {...target, exhausted: true};
          else this.errorMessage = getErrorMessage(error, $localize`Could not find the meaning in context. Try again.`);
        },
      });
  }

  protected lookupWord(word: string, context = '', language = this.fieldLanguage, options: {
    wordStart?: number; unit?: SentencePart['unit']; resolved?: boolean; senseId?: string; selectedSense?: string; targetLexemeId?: string;
  } = {}): void {
    const {resolved, senseId, selectedSense, targetLexemeId, wordStart, unit} = options;
    this.affix = null;
    const entry = word.trim();
    if (!entry) return;
    this.wordLookup?.unsubscribe();
    this.context = context;
    this.wordTarget = context.trim() && context.trim().toLowerCase() !== entry.toLowerCase()
      ? {entry, language, resolved, senseId, wordStart, unit} : undefined;
    this.loading = true;
    this.errorMessage = '';
    this.stopWaiting();
    const translation = this.translationLanguage(language);
    const ask = () => resolved || wordStart !== undefined
      ? this.discoverService.lookup(entry, language, translation, context || undefined, !resolved, senseId, !!resolved, wordStart, unit?.grammar?.verbForm)
      : this.discoverService.lookup(entry, language, translation, context || undefined);
    this.wordLookup = ask()
      .pipe(finalize(() => this.loading = false), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: lookup => {
          this.observe(lookup);
          this.showLookup(lookup, selectedSense ?? senseId, targetLexemeId);
          this.waitForEntry(lookup, entry, language, ask);
          addRecent(lookup.language, lookup.entry);
          this.recents = readRecents(this.defaultFieldLanguage);
        },
        error: error => {
          this.wordTarget = undefined;
          this.errorMessage = getErrorMessage(error, $localize`This word sheet could not be loaded. Please try again.`);
        },
      });
  }

  /**
   * "big or large" is the two words compared, unless the text is an expression of its own ("more or less"), with an
   * entry or still waiting for one, or the lexicon does not hold both words; then it is looked up as written.
   */
  private lookUpOrCompare(text: string, words: [string, string]): void {
    const language = this.fieldLanguage;
    const translation = this.translationLanguage(language);
    this.loading = true;
    this.errorMessage = '';
    this.stopWaiting();
    const failed = (error: unknown) => {
      this.loading = false;
      this.errorMessage = getErrorMessage(error, $localize`This word sheet could not be loaded. Please try again.`);
    };
    const ask = () => this.discoverService.lookup(text, language, translation);
    ask().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: whole => {
        const show = () => {
          this.loading = false;
          this.observe(whole);
          this.showLookup(whole);
          this.waitForEntry(whole, text, language, ask);
        };
        if ((whole.senses.length && whole.provider === 'lexicon') || whole.miss?.kind === 'NOT_WRITTEN') return show();
        forkJoin([this.discoverService.lookup(words[0], language, translation), this.discoverService.lookup(words[1], language, translation)])
          .pipe(takeUntilDestroyed(this.destroyRef))
          .subscribe({
            next: pair => {
              if (!pair.every(lookup => lookup.senses.length && lookup.provider === 'lexicon')) return show();
              this.loading = false;
              this.showComparison(pair);
            },
            error: show,
          });
      },
      error: failed,
    });
  }

  /** Opens the two words side by side: two lookups of the lexicon, and nothing asked of a model. */
  private compareWords(words: [string, string]): void {
    const language = this.fieldLanguage;
    const translation = this.translationLanguage(language);
    this.context = '';
    this.breakdown = null;
    this.privateText = null;
    this.loading = true;
    this.comparing = true;
    this.errorMessage = '';
    this.stopWaiting();
    forkJoin([this.discoverService.lookup(words[0], language, translation), this.discoverService.lookup(words[1], language, translation)])
      .pipe(finalize(() => this.loading = this.comparing = false), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: pair => this.showComparison(pair),
        error: error => this.errorMessage = getErrorMessage(error, $localize`These two entries could not be loaded. Please try again.`),
      });
  }

  private showComparison(pair: [DiscoverLookup, DiscoverLookup]): void {
    this.player.stop();
    this.lookup = null;
    this.breakdown = null;
    this.privateText = null;
    this.closeReport();
    this.comparison = pair;
    pair.forEach(word => this.observe(word));
    if (pair.every(lookup => lookup.senses.length)) {
      addRecent(pair[0].language, `${pair[0].entry} vs ${pair[1].entry}`);
      this.recents = readRecents(this.defaultFieldLanguage);
    }
  }

  /** The words a sense is mixed up with, each of which the sheet offers to set beside it (design Compare 1e). */
  protected confusedWith(group: SenseGroup, row: SenseRow): string[] {
    const word = group.lexeme === null ? undefined : this.lexemeFacts.get(group.lexeme);
    return (word?.relations ?? []).filter(relation => relation.compare && relation.senses.includes(row.sense.index)).map(relation => relation.lemma);
  }

  /** What the line holds to set the sheet's word beside another: "affect vs effect". */
  protected versus(other: string, lexeme: number | null = null): string {
    const lemma = this.lookup?.lexemes.find(each => each.index === lexeme)?.lemma ?? this.selectedSense?.headword ?? this.lookup?.entry ?? '';
    return `${lemma} vs ${other}`;
  }

  /** A speaker of the comparison table plays through the page's one player. */
  protected listenCompared(sound: ComparedSound): void {
    this.player.play(sound.key, sound.text, sound.variety, sound.clipUrl);
  }

  /** Whether the reader can switch the field's active language to `language` with one click. */
  protected canSwitchFieldTo(language: LanguageCode): boolean {
    if (this.fieldLanguage === language) return false;
    if (!this.signedIn) return GUEST_LANGUAGES.includes(language);
    return this.userInfoService.currentUserInfo?.activeTargetLangs.includes(language) ?? false;
  }

  protected switchFieldLanguage(language: LanguageCode): void {
    this.searchText = this.queryText;
    this.sourceLanguage = null;
    this.followLanguage(language);
    this.recents = readRecents(this.defaultFieldLanguage);
    this.closeSuggestions();
  }

  protected lookupInLanguage(language: LanguageCode): void {
    if (!this.lookup) return;
    this.lookupWord(this.lookup.entry, '', language);
  }

  /** The word a missing entry would be written under, when the reader's word is only a form of it. */
  protected get missBaseWord(): string | null {
    const word = this.lookup?.miss?.word;
    return word && word.toLocaleLowerCase() !== this.lookup?.entry.toLocaleLowerCase() ? word : null;
  }

  /** The word whose entry is being written while the reader waits, which the sheet names; null when none is on its way. */
  protected get writingWord(): string | null {
    return entryBeingWritten(this.lookup) ? this.lookup?.wanted?.word ?? null : null;
  }

  protected isFluentLanguage(language: LanguageCode): boolean {
    return this.userInfoService.currentUserInfo?.fluentLangs.includes(language) ?? false;
  }

  /** Only a member can flag, and only a lexicon entry: the old providers' senses have nowhere to be fixed. */
  protected get canReport(): boolean {
    return this.signedIn && this.lookup?.provider === 'lexicon';
  }

  /** Opens the report panel for the word, or for one sense; a second tap on the same flag closes it. */
  protected openReport(row: SenseRow | null, event?: Event): void {
    event?.stopPropagation();
    const lookup = this.lookup;
    const at = row?.sense.key ? row.sense.index : 'word';
    if (!lookup || this.reporting === at) {
      this.closeReport();
      return;
    }
    const sense = at === 'word' ? null : row!.sense;
    const headword = sense?.headword ?? lookup.senses[0]?.headword ?? lookup.entry;
    this.reporting = at;
    this.reportSubject = sense ? $localize`sense ${row!.number}:number: of “${headword}:headword:”` : `“${headword}”`;
    const context = [lookup.sourceContext, this.context].find(value => value?.trim());
    this.reportTarget = {
      language: lookup.language,
      headword,
      senseKey: sense?.key ?? null,
      context: context ? context.slice(0, 1000) : null,
      book: this.sourceBook || null,
    };
  }

  protected closeReport(): void {
    this.reporting = null;
    this.reportTarget = null;
  }

  /** Anyone may share, signed in or not: the link opens the public dictionary page, which needs no account. */
  protected canShare(sense: DiscoverSense | null): boolean {
    return !!sense && !!this.lookup && shareUrl(this.lookup.language, sense, true) !== null;
  }

  /** Shares the word, one meaning or the public page of a kept card. */
  protected async share(row: SenseRow | null, event?: Event, publicId?: string): Promise<void> {
    event?.stopPropagation();
    const lookup = this.lookup;
    const sense = row?.sense ?? this.selectedSense;
    if (!lookup || !sense) return;
    const url = publicId ? SharedLinkService.cardLink(publicId) : shareUrl(lookup.language, sense, row !== null);
    if (!url) return;
    if (this.signedIn) return this.chatShare.open(url);
    const headword = sense.headword ?? lookup.entry;
    const outcome = await shareLink(url, headword, sense.definition ? `${headword}: ${sense.definition}` : headword);
    if (outcome === 'cancelled') return;
    if (outcome !== 'failed') this.analytics.track('share_link_created', {kind: publicId ? 'card' : row ? 'sense' : 'word', method: outcome});
    if (outcome === 'sent') return;
    clearTimeout(this.sharedTimer);
    this.shared = {
      at: publicId ? 'card' : row ? row.sense.index : 'word',
      copied: outcome === 'copied',
      note: outcome === 'copied' ? $localize`Link copied` : $localize`Couldn’t copy the link`,
    };
    this.sharedTimer = setTimeout(() => {
      this.shared = null;
      this.changes.markForCheck();
    }, 2500);
    this.changes.markForCheck();
  }

  protected selectRow(index: number): void {
    this.selectedRow = index;
  }

  /** A dictionary ranking alone says nothing about the meaning in this sentence. */
  private defaultRow(): number {
    if (!this.wordTarget || this.wordTarget.phrase || this.contextMatch) return 0;
    return this.senseRows.length === 1 && this.lookup?.resolutionStatus !== 'unmatched' && !this.wordTarget.resolved ? 0 : -1;
  }

  protected toggleMore(): void {
    this.expanded = !this.expanded;
    if (!this.expanded && this.selectedRow >= SENSES_SHOWN) this.selectedRow = this.defaultRow();
    this.senseGroups = this.visibleGroups();
  }

  /** The sheet number of a sense by its index: a form or a relation that belongs to some senses names them by it. */
  protected senseNumbers(indexes: number[]): string {
    const numbers = this.senseRows.filter(row => indexes.includes(row.sense.index)).map(row => row.number).sort((a, b) => a - b);
    if (!numbers.length) return '';
    return numbers.length === 1 ? $localize`meaning ${numbers[0]}:number:` : $localize`meanings ${numberRanges(numbers)}:numbers:`;
  }

  /** The lemma over a group when it is not the sheet's own headline: "kraft" under Kraft. */
  protected groupLemma(group: SenseGroup): string {
    const lemma = this.lookup?.lexemes.find(lexeme => lexeme.index === group.lexeme)?.lemma ?? '';
    return lemma && lemma !== (this.selectedSense?.headword ?? this.lookup?.entry) ? lemma : '';
  }

  protected partOfSpeechLabel(partOfSpeech: string | null): string {
    return partOfSpeechLabel(partOfSpeech);
  }

  /** A grammar line in pieces: the words of the entry's language in it are printed apart. */
  protected readonly citedParts = citedParts;
  protected readonly frameParts = frameParts;

  protected entryTitleId(index: number): string {
    return index === 0 ? this.titleId : `${this.titleId}-${index + 1}`;
  }

  protected jumpToEntry(index: number): void {
    const title = this.host.nativeElement.querySelector<HTMLElement>(`#${this.entryTitleId(index)}`);
    title?.focus({preventScroll: true});
    title?.closest('article')?.scrollIntoView({block: 'start'});
  }

  protected matchesUsage(phrase: string): boolean {
    const searched = this.lookup?.matchedText ?? this.lookup?.entry;
    return phrase.trim().normalize().toLowerCase() === searched?.trim().normalize().toLowerCase();
  }

  /** Keep on the selected row, Kept to take it back; a guest is sent to sign in. */
  protected toggleKeep(row: SenseRow, event?: Event): void {
    event?.stopPropagation();
    const lookup = this.lookup;
    if (!lookup) return;
    if (!this.signedIn) {
      void this.router.navigate(['/auth']);
      return;
    }
    const sense = row.sense;
    if (this.keeping.has(sense.index)) return;
    this.keeping.add(sense.index);
    this.keepError = '';
    const release = () => this.keeping.delete(sense.index);
    const cardId = this.keptCards.get(sense.index)?.id;
    if (cardId) {
      this.cardService.deleteCard(cardId).pipe(finalize(release), takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => this.keptCards.delete(sense.index),
        error: error => this.keepError = getErrorMessage(error, $localize`The sense could not be taken back. Please try again.`),
      });
      return;
    }
    this.cardService.createCard(cardFor(lookup, sense)).pipe(finalize(release), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: card => {
        if (this.lookup === lookup && card.id) this.keptCards.set(sense.index, card);
        this.recents = removeRecent(lookup.language, lookup.entry);
      },
      error: error => this.keepError = getErrorMessage(error, $localize`The sense could not be kept. Please try again.`),
    });
  }

  /** The column a sense's readings stand in, which lights from header to last row; -1 for a one-column word. */
  protected get litColumn(): number {
    return this.litColumnOf(this.hoveredSense ?? this.selectedSense?.index);
  }

  /** The senses taking the reading under the pointer, or the one playing (touch has no hover), lit in the list. */
  protected get litSenses(): number[] {
    if (!this.pronunciationTable.columns.length) return [];
    const playing = this.pronunciations.find(pronunciation => speakerKey(pronunciation) === this.player.playing());
    return (this.hoveredReading ?? playing)?.senses ?? [];
  }

  protected cellLit(cell: PronunciationCell): boolean {
    return this.litColumn >= cell.column && this.litColumn < cell.column + cell.span;
  }

  /**
   * Where a word said like this one is said alike, when not everywhere and for every meaning: "American",
   * "meanings 1–2", "British, meaning 3"; empty when it holds for all the sheet shows.
   */
  protected homophoneNote(homophone: DiscoverHomophone): string {
    const parts: string[] = [];
    const varieties = [...new Set(this.pronunciations.map(pronunciation => pronunciation.variety))];
    if (varieties.some(variety => !homophone.varieties.includes(variety))) {
      parts.push(homophone.varieties.filter(variety => varieties.includes(variety)).map(variety => this.varietyLabel(variety)).join(', '));
    }
    if (this.senseRows.some(row => !homophone.senses.includes(row.sense.index))) {
      const numbers = this.senseRows.filter(row => homophone.senses.includes(row.sense.index)).map(row => row.number).sort((a, b) => a - b);
      parts.push(numbers.length === 1
        ? $localize`meaning ${numbers[0]}:number:`
        : $localize`meanings ${numberRanges(numbers)}:numbers:`);
    }
    return parts.filter(Boolean).join(', ');
  }

  /** The language is one whose transcription waits to be asked for, and the sheet has one to show. */
  protected get transcriptionFolds(): boolean {
    return !leadsWithTranscription(this.lookup?.pronunciationGuide) && (this.lookup?.pronunciations ?? []).some(each => Boolean(each.ipa));
  }

  protected get transcriptionShown(): boolean {
    return leadsWithTranscription(this.lookup?.pronunciationGuide) || this.transcriptionOpen;
  }

  /** Some transcription on the sheet can be written out in the reader's letters. */
  protected get canRespell(): boolean {
    return (this.lookup?.pronunciations ?? []).some(each => Boolean(each.respelling));
  }

  protected togglePlainLetters(): void {
    this.plainLetters = !this.plainLetters;
    choosePlainLetters(this.plainLetters);
    this.buildPronunciationTable();
  }

  /** "American, Australian": the accents folded under the learner's on a phone. */
  protected get otherAccents(): string {
    return this.pronunciationTable.rows.slice(1).map(row => this.varietyLabel(row.variety)).join(', ');
  }

  /** What P plays: the selected sense's column in the learner's accent, its first reading. */
  private get selectedReading(): DiscoverPronunciation | null {
    const learner = this.pronunciationTable.rows[0];
    const column = Math.max(this.litColumnOf(this.selectedSense?.index), 0);
    const cell = learner?.cells.find(each => column >= each.column && column < each.column + each.span);
    const contextual = learner?.cells.flatMap(c => c.lines.flat()).find(voice => voice.pronunciation.matchesContext);
    if (contextual) return contextual.pronunciation;
    return cell?.lines[0]?.[0]?.pronunciation ?? null;
  }

  private litColumnOf(sense: number | undefined): number {
    return this.pronunciationTable.columns.findIndex(column => sense !== undefined && column.senses.includes(sense));
  }

  protected listenExample(row: SenseRow, event: Event): void {
    event.stopPropagation();
    if (!row.example) return;
    const variety = this.pronunciations[0]?.variety ?? this.lookup?.language.toLowerCase() ?? '';
    this.player.play(`example:${row.sense.index}`, row.example.text, variety, null);
  }

  protected varietyLabel(tag: string): string {
    return varietyLabel(this.lookup?.language ?? this.fieldLanguage, tag, this.locale);
  }

  private observe(lookup: DiscoverLookup, kind: 'INSPECTED' | 'TRANSLATED' = 'INSPECTED'): void {
    if (this.signedIn) this.encounters.record({language: lookup.language, entries: [lookup.entry],
      source: 'DISCOVER', kind, context: lookup.sourceContext ?? undefined});
  }

  private showLookup(lookup: DiscoverLookup, senseId?: string, targetLexemeId?: string): void {
    this.player.stop();
    this.comparison = null;
    this.lookup = lookup;
    const parts = this.wordTarget?.unit?.parts ?? lookup.contextParts;
    this.contextMarks = contextMarks(this.context, parts);
    this.senseRows = groupSenses(lookup.senses);
    this.sheetNumbers = new Map(this.senseRows.map(row => [row.sense.index, row.number]));
    this.meanings = new MeaningView(lookup, this.userInfoService.currentUserInfo, this.senseRows.map(row => row.sense));
    if ((senseId || targetLexemeId || lookup.resolutionStatus === 'matched') && this.meanings.hasOverlap) this.meanings.definitions = true;
    const varietyName = (tag: string) => this.varietyLabel(tag);
    this.senseFacts = new Map(lookup.senses.map(sense => [sense.index, senseFacts(sense, lookup.language, varietyName, this.locale)]));
    this.lexemeFacts = new Map(lookup.lexemes.map(lexeme => [lexeme.index, lexemeFacts(lexeme, lookup.language, varietyName, lookup.senses, this.locale)]));
    this.setPronunciationRows();
    this.focusedGroup = targetLexemeId ? lookup.lexemes.find(word => word.id === targetLexemeId)?.index ?? null : null;
    const chosen = this.senseRows.findIndex(row =>
      senseId ? row.sense.key === senseId : this.focusedGroup !== null && row.sense.lexeme === this.focusedGroup);
    this.selectedRow = chosen >= 0 ? chosen : this.defaultRow();
    this.expanded = this.focusedGroup !== null || this.selectedRow >= SENSES_SHOWN;
    if (this.focusedGroup !== null) {
      afterNextRender(() => this.host.nativeElement.querySelector('.linked-group')?.scrollIntoView({block: 'start'}), {injector: this.injector});
    }
    this.senseGroups = this.visibleGroups();
    this.keptCards = new Map();
    this.keepError = '';
    this.closeReport();
    if (this.signedIn) this.loadKept(lookup);
    this.loadBookExamples(lookup);
  }

  /**
   * Asks for sentences from books once the sheet is up, so the lookup never waits for them. Only lexicon senses
   * have a key to place a sentence under. A question that fails, and an answer that comes after another word has
   * been looked up, change nothing: the sheet stays as it is and says nothing.
   */
  private loadBookExamples(lookup: DiscoverLookup): void {
    this.bookExamplesAsk?.unsubscribe();
    this.bookExamples = new Map();
    this.moreFromBooks = new Set();
    if (!lookup.senses.some(sense => sense.key)) return;
    this.bookExamplesAsk = this.discoverService.bookExamples(lookup.entry, lookup.language)
      .pipe(catchError(() => EMPTY), takeUntilDestroyed(this.destroyRef))
      .subscribe(bySense => {
        if (this.lookup !== lookup) return;
        this.bookExamples = new Map(Array.from(bySense, ([key, examples]) => [key, examples.map(shownBookExample)]));
      });
  }

  protected showMoreFromBooks(senseKey: string, event: Event): void {
    event.stopPropagation();
    this.moreFromBooks.add(senseKey);
  }

  /**
   * While the entry is being written, asks how far it has come: a light question, not the lookup, which would cost a
   * translation and count as the reader looking the word up again. The server holds each question until there is news
   * or its hold runs out, and the next is asked the moment a "still" comes back; one question at a time, with a pause
   * first when the "still" was not held or the question failed. Nothing shows that it is asking: the loading line, the
   * address and the recents stay as they are. Once the entry is published the word is looked up one more time and the
   * answer shown; one published a moment ago is looked up at once. Put off to a later day, or not heard of in time,
   * the sheet says to look again later; when it could not be written, what it said before any of this. Any other
   * lookup, and leaving the page, stops it.
   */
  private waitForEntry(shown: DiscoverLookup, entry: string, language: LanguageCode, lookUp: () => Observable<DiscoverLookup>): void {
    this.stopWaiting();
    const word = shown.wanted?.word;
    if (!word || !entryBeingWritten(shown)) return;
    this.waiting = followEntry(this.discoverService, shown, entry, language, update => {
      this.lookup = {...shown, wanted: update};
    }).pipe(
      switchMap(state => state === 'WRITTEN'
        ? lookUp().pipe(catchError(() => of<'LATER'>('LATER')))
        : of<'LATER' | 'FAILED'>(state === 'LATER' ? 'LATER' : 'FAILED')),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(end => {
      if (typeof end === 'string') this.lookup = {...shown, wanted: {word, state: end}};
      // The one lookup is the last: an answer that is still waiting is not waited for again.
      else this.showLookup(entryBeingWritten(end) ? {...end, wanted: {word, state: 'LATER'}} : end);
    });
  }

  protected readonly entryProgressLabel = entryProgressLabel;

  protected get canRequestEntry(): boolean {
    return !!this.userInfoService.currentUserInfo?.premium && !this.lookup?.wanted && this.lookup?.miss?.generation === 'ON_DEMAND';
  }

  protected requestEntry(): void {
    const shown = this.lookup;
    if (!shown || !this.canRequestEntry || this.loading) return;
    this.loading = true;
    this.errorMessage = '';
    this.discoverService.requestEntry(shown.entry, shown.language).pipe(
      finalize(() => this.loading = false), takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: status => {
        if (this.lookup !== shown) return;
        if (status.state === 'NOT_WANTED' || !status.word) {
          this.errorMessage = $localize`This entry is unavailable for generation.`;
          return;
        }
        const updated = {...shown, wanted: {...status, state: status.state, word: status.word}};
        this.lookup = updated;
        this.waitForEntry(updated, shown.entry, shown.language, () =>
          this.discoverService.lookup(shown.entry, shown.language, shown.translationLanguage, shown.sourceContext ?? undefined, false));
      },
      error: error => this.errorMessage = getErrorMessage(error, $localize`Could not request this entry. Please try again.`),
    });
  }

  private stopWaiting(): void {
    this.waiting?.unsubscribe();
    this.waiting = null;
  }

  /** Marks the senses of this entry already kept, so Keep does not make a second card of one. */
  private loadKept(lookup: DiscoverLookup): void {
    this.cardService.getCardsInLanguage(lookup.language).pipe(catchError(() => of<CardDto[]>([])), takeUntilDestroyed(this.destroyRef))
      .subscribe(cards => {
        if (this.lookup !== lookup) return;
        for (const sense of lookup.senses) {
          const card = keptCard(cards, lookup, sense);
          if (card?.id) this.keptCards.set(sense.index, card);
        }
      });
  }

  /** Every variety keeps its row even when it transcribes the word like another: the recordings still differ. */
  private buildPronunciationTable(): void {
    this.pronunciationTable = pronunciationTable(this.pronunciations, this.senseRows, partOfSpeech => this.partOfSpeechLabel(partOfSpeech), this.plainLetters);
  }

  private setPronunciationRows(): void {
    this.buildPronunciationTable();
    this.hoveredSense = null;
    this.hoveredReading = null;
    this.otherAccentsOpen = false;
    this.transcriptionOpen = false;
  }

  private visibleGroups(): SenseGroup[] {
    return toGroups(this.expanded ? this.senseRows : this.senseRows.slice(0, SENSES_SHOWN));
  }

  /** ↑↓ move the selection over the rows shown, K keeps the selected one, P plays the headword (⇧P slow). */
  private sheetShortcut(event: KeyboardEvent): boolean {
    if (!this.lookup || this.loading || event.ctrlKey || event.metaKey || event.altKey) return false;
    const shown = this.expanded ? this.senseRows.length : Math.min(SENSES_SHOWN, this.senseRows.length);
    const key = event.key.toLowerCase();
    if (this.meanings?.grouped && key !== 'p') return false;
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && shown && !event.shiftKey) {
      const step = event.key === 'ArrowDown' ? 1 : -1;
      this.selectedRow = Math.min(Math.max(this.selectedRow + step, 0), shown - 1);
    } else if (key === 'k' && !event.shiftKey && this.senseRows[this.selectedRow]) {
      this.toggleKeep(this.senseRows[this.selectedRow]);
    } else if (key === 'p' && this.selectedReading) {
      this.player.listen(this.selectedReading, this.selectedSense?.headword ?? this.lookup.entry, event.shiftKey);
    } else {
      return false;
    }
    event.preventDefault();
    return true;
  }

  protected get canResolvePassage(): boolean {
    return !!this.userInfoService.currentUserInfo?.premium;
  }

  protected signInForTranslation(passage: DiscoverBreakdown): void {
    const text = passage.unresolvedText ?? passage.sentences.map(sentence => sentence.text).join(' ');
    const path = this.router.createUrlTree(['/discover', passage.language.toLowerCase()], {queryParams: {text}});
    this.returnPath.remember(this.router.serializeUrl(path));
    void this.router.navigate(['/auth'], {fragment: 'sign-in'});
  }

  protected translatePassage(passage: DiscoverBreakdown, generate: boolean): void {
    if (!passage.sentences.length || passage.translationState === 'translating') return;
    const target = passage.translationTarget ?? this.translationLanguage(passage.language);
    passage.translationTarget = target;
    passage.translationState = generate ? 'translating' : 'checking';
    this.breakdownService.translatePassage(passage, target, generate).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: lines => {
        if (generate && this.signedIn && lines.length) this.encounters.record({language: passage.language,
          source: 'DISCOVER', kind: 'TRANSLATED', entries: [passage.sentences.map(sentence => sentence.text).join(' ')]});
        lines.forEach((line, i) => passage.sentences[i].translation = line);
        passage.translationState = lines.length ? 'available' : 'missing';
      },
      error: error => passage.translationState = !generate ? 'missing' : httpStatus(error) === 429 ? 'limited' : 'failed',
    });
  }

  protected breakDown(text: string, generate = false): void {
    this.translationRequest?.unsubscribe();
    this.entryJumpAt = undefined;
    this.breakdownDefinitions = true;
    this.breakdownLines = null;
    this.translationsFailed = false;
    this.wordLookup?.unsubscribe();
    this.resolving?.unsubscribe();
    const asked = this.fieldLanguage;
    this.lookup = null;
    this.comparison = null;
    this.privateText = null;
    this.errorMessage = '';
    this.correctedFrom = null;
    this.breakingDown = true;
    this.stopWaiting();
    if (!generate) this.breakdown = null;
    this.resolving = this.breakdownService.breakdown(text, asked, generate)
      .pipe(finalize(() => this.breakingDown = false), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: breakdown => {
          this.breakdown = breakdown;
          this.showBreakdown = !!breakdown.sentences[0]?.rows;
          this.translatePassage(breakdown, false);
          if (breakdown.language !== asked) {
            this.correctedFrom = asked;
            if (this.commandLanguage) {
              if (this.fieldLanguage === asked && this.queryText.trim() === text) {
                this.searchText = `/${breakdown.language.toLowerCase()} ${text}`;
              }
            } else this.followLanguage(breakdown.language);
          }
        },
        error: error => this.errorMessage = getErrorMessage(error, $localize`This text could not be broken down. Please try again.`),
      });
  }

  private saveToReader(text: string): void {
    this.lookup = null;
    this.comparison = null;
    this.breakdown = null;
    this.errorMessage = '';
    this.savingText = true;
    this.stopWaiting();
    this.breakdownService.saveToReader(text)
      .pipe(finalize(() => this.savingText = false), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: saved => this.privateText = saved,
        error: error => this.errorMessage = getErrorMessage(error, $localize`The text could not be saved to the reader. Please try again.`),
      });
  }

  /** A wrong guess is corrected after ↵: the field's language follows the text it was given. */
  private followLanguage(language: LanguageCode): void {
    if (!this.signedIn) {
      this.setGuestLanguage(language);
    } else if (this.userInfoService.currentUserInfo?.activeTargetLangs.includes(language)) {
      this.sourceLanguage = null;
      this.preferredLanguage = language;
      this.currentLanguage = language;
      this.languageService.setCurrentLanguage(language);
      this.syncLanguageUrl(language);
    }
  }

  private setGuestLanguage(language: LanguageCode): void {
    this.affix = null;
    this.sourceLanguage = null;
    this.guestLanguage = language;
    this.chip = null;
    this.recents = readRecents(language);
    rememberGuestLanguage(language);
    this.requestSuggestions();
    this.syncLanguageUrl(language);
  }

  /** Keeps a language-pinned URL (/discover/de or ?language=de) aligned with the active language control. */
  private syncLanguageUrl(language: LanguageCode): void {
    const pathLanguage = this.routePathLanguage;
    const queryLanguage = this.routeQueryLanguage;
    if (!pathLanguage && !queryLanguage) return;
    const target = language.toLowerCase();
    if (pathLanguage?.toLowerCase() === target && !queryLanguage) return;
    if (!pathLanguage && queryLanguage?.toLowerCase() === target) return;
    const commands = pathLanguage ? ['/discover', target] : ['/discover'];
    const queryParams: Record<string, string | null> = {language: pathLanguage ? null : target};
    if (this.lookup?.language !== language) {
      queryParams['text'] = null;
      queryParams['context'] = null;
      queryParams['sense'] = null;
      queryParams['lexeme'] = null;
      queryParams['senseId'] = null;
      queryParams['selectedSense'] = null;
      queryParams['passage'] = null;
    }
    this.routePathLanguage = pathLanguage ? target : null;
    this.routeQueryLanguage = pathLanguage ? null : target;
    this.syncingUrl = true;
    void this.router.navigate(commands, {queryParams, queryParamsHandling: 'merge', replaceUrl: true})
      .finally(() => this.syncingUrl = false);
  }

  /** Asks for rows while the line holds a word or short expression; anything longer asks for none. */
  private requestSuggestions(): void {
    const prefix = this.queryText.trim().replace(/\s+/g, ' ');
    const enoughText = prefix.length >= 2 || /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]$/u.test(prefix);
    const wanted = !affixQuery(prefix, this.fieldLanguage) && !this.unknownLanguage && enoughText && prefix.length <= 64 && !this.queryText.includes('\n') && !/[.!?…]$/.test(prefix) && this.tier !== 'compare';
    if (!wanted) this.suggestions = [];
    this.suggestionQueries.next(wanted
      ? {prefix, language: this.fieldLanguage, glossLanguage: this.translationLanguage(this.fieldLanguage)}
      : null);
  }

  private closeSuggestions(): void {
    this.suggestions = [];
    this.activeSuggestion = -1;
    this.suggestionQueries.next(null);
  }

  private applyChip(index: number): void {
    const chip = this.chip;
    const field = this.field?.nativeElement;
    if (!chip || !field) return;
    const text = this.searchText.slice(0, chip.position) + chip.ring[index] + this.searchText.slice(chip.position + 1);
    this.searchText = text;
    this.chip = {...chip, index};
    field.value = text;
    field.focus({preventScroll: true});
    field.setSelectionRange(chip.position + 1, chip.position + 1);
    this.requestSuggestions();
    this.scheduleLayout();
  }

  private clearField(): void {
    this.affix = null;
    if (this.field) this.field.nativeElement.value = '';
    this.searchText = '';
    this.context = '';
    this.chip = null;
    this.closeSuggestions();
    this.scheduleLayout();
  }

  private focusField(): void {
    this.field?.nativeElement.focus({preventScroll: true});
  }

  private recentButtons(): HTMLButtonElement[] {
    return Array.from(this.recentRow?.nativeElement.querySelectorAll('button') ?? []);
  }

  /** Grows the line with its text, and floats the chip above the letter it offers variants for. */
  private scheduleLayout(): void {
    if (typeof requestAnimationFrame === 'undefined') return;
    cancelAnimationFrame(this.layoutFrame);
    this.layoutFrame = requestAnimationFrame(() => {
      const field = this.field?.nativeElement;
      if (!field) return;
      const scrollTop = field.scrollTop;
      field.style.height = 'auto';
      field.style.height = `${field.scrollHeight}px`;
      field.scrollTop = scrollTop;
      if (this.mirror) this.mirror.nativeElement.style.width = `${field.clientWidth}px`;
      const mark = this.mark?.nativeElement;
      if (this.chip && mark) {
        this.chipX = mark.offsetLeft + mark.offsetWidth / 2;
        this.chipY = mark.offsetTop - field.scrollTop;
      }
    });
  }

  private preferredVariety(): string | null {
    const language = this.lookup?.language;
    return this.userInfoService.currentUserInfo?.learners.find(learner => learner.language === language)?.variety ?? null;
  }

  private translationLanguage(language: LanguageCode): LanguageCode {
    const fluent = this.userInfoService.currentUserInfo?.fluentLangs.find(fluentLanguage => fluentLanguage !== language);
    if (fluent) return fluent;
    return language === LanguageCode.EN ? LanguageCode.UK : LanguageCode.EN;
  }
}
