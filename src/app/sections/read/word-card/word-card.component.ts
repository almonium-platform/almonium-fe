import {ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject} from '@angular/core';
import {Router} from '@angular/router';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {Subscription, finalize} from 'rxjs';
import {LanguageCode} from '../../../models/language.enum';
import {CardService} from '../../../services/card.service';
import {LanguageNameService} from '../../../services/language-name.service';
import {UserInfoService} from '../../../services/user-info.service';
import {ReturnPathService} from '../../../services/return-path.service';
import {varietyLabel} from '../../../shared/language-varieties';
import {getErrorMessage} from '../../../shared/http-error';
import {EmblemComponent} from '../../../shared/emblem/emblem.component';
import {readingLabel} from '../../discover/entry-shape';
import {PronunciationPlayer} from '../../discover/pronunciation-player';
import {PronunciationSpeakerComponent} from '../../discover/pronunciation-speaker.component';
import {pronunciationReadings} from '../../discover/pronunciation-table';
import {MeaningView} from '../../discover/meaning-view';
import {MeaningViewComponent} from '../../discover/meaning-view.component';
import {plainLettersChosen, pronunciationGroups, saidOnOneLine, sharedPronunciation, syllablesFor} from '../../discover/said';
import {DiscoverLookup, DiscoverSense, DiscoverService, entryBeingWritten} from '../../discover/discover.service';
import {entryProgressLabel, followEntry} from '../../discover/entry-progress';
import {EntryReportComponent} from '../../discover/report/entry-report.component';
import {SyllablesComponent} from '../../discover/syllables.component';
import {EntryDraftComponent} from '../../discover/entry-draft.component';
import {EntryReport} from '../../discover/report/entry-report.service';

/** Use the full entry to decide which readings can be synthesised before narrowing to the card's sense. */
function cardReadings(lookup: DiscoverLookup) {
  const all = lookup.pronunciations;
  const voices = pronunciationReadings(all);
  const matched = all.find(p => p.matchesContext);
  const selected = matched?.senses ?? [lookup.senses[0]?.index];
  const readings = all.filter(p => !p.senses.length || p.senses.some(id => selected.includes(id)));
  const conditioned = readings.some(p => Boolean(p.context) || p.matchesContext);
  const plain = plainLettersChosen();
  const common = sharedPronunciation(readings, plain);
  const groups = pronunciationGroups(readings, plain).map(accents => {
    const reading = accents[0];
    const transcription = conditioned || reading.form
      ? reading.ipa
      : saidOnOneLine({pronunciations: [reading], pronunciationGuide: lookup.pronunciationGuide}, reading.ipa, plain);
    return {reading, transcription, voices: accents.map(accent => voices.get(accent)!)};
  });
  return {groups, syllables: common?.syllables, pending: readings.filter(p => !voices.get(p)!.playable).length};
}

/** The articles that carry gender in the languages the dictionary returns them for. */
const ARTICLE_GENDERS: Record<string, string> = {
  der: 'masc.', die: 'fem.', das: 'neut.',
  le: 'masc.', la: 'fem.',
  el: 'masc.',
  il: 'masc.', lo: 'masc.',
  o: 'masc.', a: 'fem.',
};

/**
 * The word card as a dictionary plate (G1): headword, IPA, part of speech with the gender as an
 * article rather than a label, numbered senses, and the sentence the reader actually met it in.
 * Save keeps it for review; the fold mark opens the full sheet in Discover.
 *
 * A guest sees every sense (J6); only the save slot changes, into the account ask in the same
 * shape. When no sense exists the primary action becomes the thing that can be done: write one.
 * No primary button on the card is ever disabled.
 */
@Component({
  selector: 'app-word-card',
  providers: [PronunciationPlayer],
  imports: [PronunciationSpeakerComponent, MeaningViewComponent, EmblemComponent, EntryReportComponent, EntryDraftComponent, SyllablesComponent],
  templateUrl: './word-card.component.html',
  styleUrl: './word-card.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WordCardComponent implements OnChanges {
  protected readonly varietyLabel = varietyLabel;
  protected readonly player = inject(PronunciationPlayer);
  protected readings?: ReturnType<typeof cardReadings>;
  protected readonly syllablesFor = syllablesFor;
  protected readonly readingLabel = readingLabel;
  @Input({required: true}) entry = '';
  @Input() senseId?: string;
  @Input() context = '';
  @Input({required: true}) language: LanguageCode = LanguageCode.EN;
  @Input({required: true}) translationLanguage: LanguageCode = LanguageCode.EN;
  /** Where the sentence comes from: the book's title, shown under the quotation. */
  @Input() source = '';
  /** The library edition the word is being read in, so a saved word remembers where it was met. */
  @Input() sourceBookId: string | null = null;
  /** The reader's own upload the page is of, when it is not a library book. */
  @Input() sourceImportId: string | null = null;
  /** The chapter being read, as the reader numbers it, so a saved word remembers that too. */
  @Input() sourceChapter: number | null = null;
  /** The edition's slug, which a report on the word names the book by. */
  @Input() bookSlug: string | null = null;
  /** The book's level, shown beside the language in the kicker. */
  @Input() level: string | null = null;
  /** The form met in the text, when it differs from the entry; it is what the sentence marks. */
  @Input() highlight = '';
  /** The word was kept the moment the account existed: save once the lookup lands, no second tap. */
  @Input() autoSave = false;
  @Output() closed = new EventEmitter<void>();
  /** The entry that was just kept, so the list behind the card can mark it. */
  @Output() savedEntry = new EventEmitter<string>();

  private readonly discoverService = inject(DiscoverService);
  private readonly cardService = inject(CardService);
  private readonly userInfoService = inject(UserInfoService);
  private readonly languageNameService = inject(LanguageNameService);
  private readonly router = inject(Router);
  private readonly returnPath = inject(ReturnPathService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  protected lookup: DiscoverLookup | null = null;
  protected loading = false;
  protected error = '';
  protected saving = false;
  protected saved = false;
  protected saveError = '';
  /** The report panel that is open: for the word, or for the sense with this index. */
  protected reporting: 'word' | number | null = null;
  protected reportTarget: Omit<EntryReport, 'reason' | 'comment'> | null = null;
  protected reportSubject = '';
  protected readonly reportLabel = $localize`Report a problem`;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['entry'] || changes['senseId'] || changes['language'] || changes['translationLanguage'] || changes['context']) {
      this.load();
    }
  }

  protected get signedIn(): boolean {
    return this.userInfoService.currentUserInfo !== null;
  }

  protected get languageLabel(): string {
    const name = this.languageNameService.getLanguageName(this.language);
    return this.level ? `${name} · ${this.level}` : name;
  }

  protected get firstSense(): DiscoverSense | null {
    return this.lookup?.senses[0] ?? null;
  }

  /** The headword without its article, so the article can be set apart in plum. */
  protected get headword(): string {
    const raw = this.nonBlank(this.firstSense?.headword) ?? this.nonBlank(this.lookup?.entry) ?? this.entry;
    const article = this.article;
    return article ? raw.slice(article.length).trim() : raw;
  }

  protected get article(): string | null {
    const raw = this.firstSense?.headword ?? '';
    const [first, ...rest] = raw.split(/\s+/);
    if (rest.length === 0) return null;
    return first.toLowerCase() in ARTICLE_GENDERS ? first : null;
  }

  /**
   * How the word is said, on the card's one line: what its language leads with (the stressed spelling of a Ukrainian
   * word, nothing for a Spanish one), else the transcription, in plain letters when the reader chose them in Discover.
   */
  protected get transcription(): string | null {
    return saidOnOneLine(this.lookup, this.firstSense?.transcription, plainLettersChosen());
  }

  /** "noun, fem." when the article tells us; the part of speech alone otherwise. */
  protected get partOfSpeech(): string | null {
    const pos = this.firstSense?.partOfSpeech;
    const gender = this.article ? ARTICLE_GENDERS[this.article.toLowerCase()] : null;
    if (!pos) return gender;
    return gender ? `${pos}, ${gender}` : pos;
  }

  protected get frequencyBand(): string | null {
    return this.lookup?.frequency?.band ?? null;
  }

  protected senses: DiscoverSense[] = [];
  protected meanings?: MeaningView;

  protected showDefinitions(definitions: boolean): void {
    if (!this.meanings || this.meanings.definitions === definitions) return;
    this.meanings.definitions = definitions;
    if (typeof this.reporting === 'number') this.closeReport();
  }

  /** The sentence with the looked-up word marked, split so the template needs no innerHTML. */
  protected get contextParts(): {text: string; hit: boolean}[] {
    const context = this.nonBlank(this.lookup?.sourceContext) ?? this.context;
    if (!context) return [];
    const needle = (this.highlight || this.entry).trim();
    if (!needle) return [{text: context, hit: false}];
    let index = context.toLowerCase().indexOf(needle.toLowerCase());
    if (index < 0 && this.highlight) index = context.toLowerCase().indexOf(this.entry.trim().toLowerCase());
    if (index < 0) return [{text: context, hit: false}];
    return [
      {text: context.slice(0, index), hit: false},
      {text: context.slice(index, index + needle.length), hit: true},
      {text: context.slice(index + needle.length), hit: false},
    ].filter(part => part.text.length > 0);
  }

  /** Nothing to look up yet, nothing found, or nothing came back: the card has no sense to save. */
  protected get hasSense(): boolean {
    return this.senses.length > 0;
  }

  /** The dictionary is writing this word's entry now; the card says so, and Discover is where it arrives by itself. */
  protected get beingWritten(): boolean {
    return entryBeingWritten(this.lookup);
  }

  protected get saveLabel(): string {
    if (!this.signedIn) return $localize`Save to review — free account`;
    return this.saving ? $localize`Saving…` : $localize`Save to review`;
  }

  protected get writeLabel(): string {
    return this.signedIn ? $localize`Write a meaning` : $localize`Write a meaning — free account`;
  }

  private nonBlank(value: string | null | undefined): string | null {
    return value?.trim() ? value : null;
  }

  protected readonly entryProgressLabel = entryProgressLabel;
  private reading?: Subscription;
  private following?: Subscription;

  protected get canResolve(): boolean {
    return !!this.userInfoService.currentUserInfo?.premium && !this.senseId && !this.lookup?.resolutionStatus
      && !!this.context.trim() && this.context.trim().toLowerCase() !== this.entry.trim().toLowerCase();
  }

  protected resolveMeaning(): void {
    this.load(false, true);
  }

  private load(refresh = false, resolve = false): void {
    this.player.stop();
    this.reading?.unsubscribe();
    this.following?.unsubscribe();
    const entry = this.entry.trim();
    if (!entry) return;
    this.loading = !refresh;
    this.error = '';
    if (!refresh && !resolve) {
      this.saved = false;
      this.saveError = '';
      this.lookup = null;
      this.readings = undefined;
      this.senses = [];
      this.meanings = undefined;
    }
    this.closeReport();
    this.cdr.markForCheck();
    const request = resolve
      ? this.discoverService.resolveWord(entry, this.language, this.translationLanguage, this.context)
      : this.discoverService.lookup(entry, this.language, this.translationLanguage, this.context || undefined, true, this.senseId);
    this.reading = request
      .pipe(finalize(() => {
        this.loading = false;
        this.cdr.markForCheck();
      }), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: lookup => {
          const matched = this.senseId && lookup.senses.find(sense => sense.key === this.senseId);
          if (matched && matched !== lookup.senses[0]) {
            lookup = {...lookup, senses: [matched, ...lookup.senses.filter(sense => sense !== matched)]};
          }
          this.readings = cardReadings(lookup);
          this.senses = lookup.senses.filter(sense => sense.translations.length > 0 || !!sense.definition);
          this.meanings = new MeaningView(lookup, this.userInfoService.currentUserInfo, this.senses);
          this.lookup = refresh && entryBeingWritten(lookup) ? {...lookup, wanted: {...lookup.wanted!, state: 'LATER'}} : lookup;
          if (!refresh && entryBeingWritten(lookup)) {
            this.following = followEntry(this.discoverService, lookup, entry, this.language, wanted => {
              this.lookup = {...lookup, wanted};
              this.cdr.markForCheck();
            }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(state => {
              if (state === 'WRITTEN') this.load(true);
              else {
                this.lookup = {...lookup, wanted: {word: lookup.wanted!.word, state: state === 'LATER' ? 'LATER' : 'FAILED'}};
                this.cdr.markForCheck();
              }
            });
          }
          if (this.autoSave && !this.saved && !this.saving && this.signedIn && this.hasSense) this.save();
        },
        error: error => this.error = getErrorMessage(error, $localize`This word could not be looked up. Try again.`),
      });
  }

  /** The auth sheet returns to this exact word, and the save happens without a second tap. */
  protected askForAccount(fragment: 'sign-up' | 'sign-in' = 'sign-up'): void {
    const tree = this.router.createUrlTree([], {
      queryParamsHandling: 'merge',
      preserveFragment: true,
      queryParams: {
        word: this.entry, senseId: this.senseId, wordLanguage: this.language, context: this.context.slice(0, 300) || undefined,
        save: 1,
      },
    });
    this.returnPath.remember(this.router.serializeUrl(tree));
    void this.router.navigate(['/auth'], {fragment});
  }

  protected save(): void {
    if (!this.signedIn) {
      this.askForAccount();
      return;
    }
    const lookup = this.lookup;
    const sense = this.senses[0];
    const meaning = sense?.translations.join(', ') || sense?.definition;
    if (!lookup || !meaning || this.saving || this.saved) return;
    const context = this.nonBlank(lookup.sourceContext) ?? this.nonBlank(this.context);
    this.saving = true;
    this.saveError = '';
    this.cdr.markForCheck();
    this.cardService.createCard({
      entry: lookup.entry,
      language: lookup.language,
      // A definition is one meaning, commas and all; only the translations are a list.
      translations: (sense?.translations.length ? sense.translations : [meaning]).map(translation => ({translation})),
      partOfSpeech: sense?.partOfSpeech ?? undefined,
      selectedSense: sense ? `${sense.index}: ${meaning}` : meaning,
      senseKey: sense?.key ?? undefined,
      sourceContext: context ?? undefined,
      sourceBookId: this.sourceBookId ?? undefined,
      sourceImportId: this.sourceImportId ?? undefined,
      sourceBookTitle: this.source || undefined,
      sourceChapter: this.source ? this.sourceChapter ?? undefined : undefined,
      learningIntents: ['UNDERSTAND'],
      itemType: lookup.entry.includes(' ') ? 'PHRASE' : 'WORD',
      examples: context ? [{example: context, translation: ''}] : [],
      activeLearning: true,
      learnt: false,
      priority: 0,
    }).pipe(finalize(() => {
      this.saving = false;
      this.cdr.markForCheck();
    }), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.saved = true;
        this.savedEntry.emit(lookup.entry);
      },
      error: error => this.saveError = getErrorMessage(error, $localize`The word could not be saved. Please try again.`),
    });
  }

  /** Only a member can flag, and only a lexicon entry: the old providers' senses have nowhere to be fixed. */
  protected get canReport(): boolean {
    return this.signedIn && this.lookup?.provider === 'lexicon';
  }

  /** Opens the report panel for the word, or for one sense; a second tap on the same flag closes it. */
  protected openReport(sense: DiscoverSense | null): void {
    const lookup = this.lookup;
    const at = sense?.key ? sense.index : 'word';
    if (!lookup || this.reporting === at) {
      this.closeReport();
      return;
    }
    const headword = sense?.headword ?? this.firstSense?.headword ?? lookup.entry;
    this.reporting = at;
    this.reportSubject = at === 'word' ? `“${headword}”` : $localize`sense ${sense!.index}:number: of “${headword}:headword:”`;
    const context = this.nonBlank(lookup.sourceContext) ?? this.nonBlank(this.context);
    this.reportTarget = {
      language: lookup.language,
      headword,
      senseKey: at === 'word' ? null : sense!.key,
      context: context ? context.slice(0, 1000) : null,
      book: this.bookSlug,
    };
  }

  protected closeReport(): void {
    this.reporting = null;
    this.reportTarget = null;
  }

  /** The fold: many becoming one. It opens the full sheet, where the reader chooses senses and intents. */
  protected openInDiscover(): void {
    void this.router.navigate(['/discover', this.language.toLowerCase()], {
      queryParams: {text: this.entry, ...(this.senseId ? {senseId: this.senseId} : {}), context: this.context || undefined, book: this.bookSlug ?? undefined, bookTitle: this.source || undefined},
    });
  }

  /** With no sense to save, the full sheet is where a meaning gets written; it needs an account too. */
  protected writeMeaning(): void {
    if (!this.signedIn) {
      this.askForAccount();
      return;
    }
    this.openInDiscover();
  }
}
