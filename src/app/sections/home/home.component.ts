import {Component, OnDestroy, OnInit, inject, ChangeDetectionStrategy} from '@angular/core';
import {Router, RouterLink} from '@angular/router';
import {forkJoin, of, Subject} from 'rxjs';
import {catchError, map, switchMap, takeUntil} from 'rxjs/operators';
import {CardDto} from '../../models/card.model';
import {LanguageCode} from '../../models/language.enum';
import {SetupStep, UserInfo} from '../../models/userinfo.model';
import {CardService} from '../../services/card.service';
import {LanguageNameService} from '../../services/language-name.service';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {UserInfoService} from '../../services/user-info.service';
import {BookCoverComponent} from '../read/book-cover/book-cover.component';
import {Book, BookshelfView, ratedLevel} from '../read/book.model';
import {ReadService} from '../read/read.service';
import {ChapterPlace, chapterPlace, groupBookChapters} from '../read/chapter-outline';
import {BookChapter} from '../read/book-chapter.model';
import {ReviewService} from '../review/review.service';
import {HarnessComponent} from '../../shared/rhythm/harness/harness.component';
import {numberWord} from '../../shared/rhythm/rhythm.model';
import {FREE_SAVED_ITEMS_LIMIT} from '../../models/plan-offer';
import {partOfSpeechLabel} from '../discover/entry-shape';

const EMPTY_SHELF: BookshelfView = {continueReading: [], available: [], favorites: []};
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The sentence a word was met in, cut around the word so the template can set it apart. */
export interface KeptSentence {
  before: string;
  word: string;
  after: string;
}

@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.less'],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [RouterLink, BookCoverComponent, HarnessComponent],
})
export class HomeComponent implements OnInit, OnDestroy {
  private readonly userService = inject(UserInfoService);
  private readonly languageService = inject(TargetLanguageDropdownService);
  private readonly readService = inject(ReadService);
  private readonly cardService = inject(CardService);
  private readonly languageNameService = inject(LanguageNameService);
  private readonly reviewService = inject(ReviewService);
  private readonly router = inject(Router);
  private readonly destroy$ = new Subject<void>();
  private readonly shelf$ = new Subject<BookshelfView>();
  /** Where the reader is in the book to continue, in the author's chapters. */
  private continuePlace: ChapterPlace<BookChapter> | null = null;
  private continueChapters = 0;

  protected userInfo: UserInfo | null = null;
  protected selectedLanguage = LanguageCode.EN;
  protected shelf: BookshelfView = EMPTY_SHELF;
  protected cards: CardDto[] = [];
  protected loading = true;
  protected loadError = false;
  protected reviewDueCount = 0;
  protected readonly today = new Intl.DateTimeFormat($localize.locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());

  ngOnInit(): void {
    this.userService.userInfo$.pipe(takeUntil(this.destroy$)).subscribe(info => {
      this.userInfo = info;
      if (info && info.setupStep !== SetupStep.COMPLETED) {
        void this.router.navigate(['/onboarding']);
      }
    });

    this.shelf$.pipe(
      switchMap(shelf => {
        const book = shelf.continueReading[0];
        this.continuePlace = null;
        if (!book?.editionSlug || !book.currentChapter) return of(null);
        // The server counts every page of a long chapter; the reader is told the author's chapters.
        return this.readService.getChapters({slug: book.editionSlug}).pipe(
          map(chapters => ({groups: groupBookChapters(chapters), sequence: book.currentChapter})),
          catchError(() => of(null)),
        );
      }),
      takeUntil(this.destroy$),
    ).subscribe(found => {
      if (!found) return;
      this.continuePlace = chapterPlace(found.groups, chapter => chapter.sequence === found.sequence);
      this.continueChapters = found.groups.length;
    });

    this.languageService.currentLanguage$.pipe(
      switchMap(language => {
        this.selectedLanguage = language;
        this.loading = true;
        this.loadError = false;
        return forkJoin({
          shelf: this.readService.getBooksForLang(language, true).pipe(
            catchError(() => {
              this.loadError = true;
              return of(EMPTY_SHELF);
            }),
          ),
          cards: this.cardService.getCardsInLanguage(language).pipe(
            catchError(() => {
              this.loadError = true;
              return of([] as CardDto[]);
            }),
          ),
          review: this.reviewService.getSummary(language).pipe(
            catchError(() => {
              this.loadError = true;
              return of(null);
            }),
          ),
        });
      }),
      takeUntil(this.destroy$),
    ).subscribe(({shelf, cards, review}) => {
      this.shelf = shelf;
      this.shelf$.next(shelf);
      this.cards = cards;
      this.reviewDueCount = review?.dueCount ?? 0;
      this.loading = false;
    });

    this.userService.loadUserInfo().pipe(takeUntil(this.destroy$)).subscribe();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  protected get continueBook(): Book | null {
    return this.shelf.continueReading[0] ?? null;
  }

  protected get hasHomeActivity(): boolean {
    return this.shelf.continueReading.length > 0 || this.cards.length > 0;
  }

  protected get recentCards(): CardDto[] {
    return [...this.cards]
      .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
      .slice(0, 4);
  }

  protected get reviewCount(): number {
    return this.reviewDueCount;
  }

  protected get shelfBooks(): Book[] {
    const unique = new Map<string, Book>();
    [...this.shelf.continueReading, ...this.shelf.favorites].forEach(book => unique.set(book.id, book));
    return [...unique.values()].slice(0, 4);
  }

  protected get suggestedBooks(): Book[] {
    // a book nobody has rated is never recommended or matched to the reader's level (W21)
    return this.shelf.available.filter(book => !book.levelProvisional).slice(0, 3);
  }

  protected get languageName(): string {
    return this.languageNameService.getLanguageName(this.selectedLanguage);
  }

  /**
   * The free plan is a billing row named FREE that stays put when premium is granted rather than
   * bought, so the row can only name the plan once it describes the membership. See
   * `Subscription.describesMembership`.
   */
  protected get planName(): string {
    const subscription = this.userInfo?.subscription;
    if (!this.userInfo?.premium) return $localize`Free`;
    if (!subscription?.describesMembership()) return $localize`Premium`;
    return subscription.name.charAt(0).toUpperCase() + subscription.name.slice(1).toLowerCase();
  }

  protected get learnerLevel(): string | null {
    return this.userInfo?.learners.find(learner => learner.language === this.selectedLanguage)?.selfReportedLevel ?? null;
  }

  protected translation(card: CardDto): string {
    return card.translations[0]?.translation ?? $localize`Translation not added yet`;
  }

  /** The mono line under a word: what kind of thing was kept, never how often it was drilled. */
  protected cardMeta(card: CardDto): string {
    const details: string[] = [];
    if (card.itemType === 'CHUNK') details.push($localize`chunk`);
    else if (card.itemType === 'PHRASE') details.push($localize`phrase`);
    else if (card.itemType === 'TEMPLATE') details.push($localize`pattern`);
    if (card.partOfSpeech) details.push(partOfSpeechLabel(card.partOfSpeech).toLocaleLowerCase());
    else if (card.tags?.[0]?.text) details.push(card.tags[0].text);
    return details.join(' · ') || $localize`saved vocabulary`;
  }

  /** The sentence the word was met in when it was saved from one, otherwise the card's own example. */
  protected sentence(card: CardDto): KeptSentence | null {
    const text = [card.sourceContext?.trim(), card.examples?.[0]?.example].find(Boolean);
    if (!text) return null;
    const lower = text.toLocaleLowerCase();
    for (const form of [card.entry, card.lemma, card.normalizedForm]) {
      const at = form ? lower.indexOf(form.toLocaleLowerCase()) : -1;
      if (form && at >= 0) return {before: text.slice(0, at), word: text.slice(at, at + form.length), after: text.slice(at + form.length)};
    }
    return {before: text, word: '', after: ''};
  }

  /** Where and when a word was kept: the book and chapter when it came from one, then the weekday or the date. */
  protected provenance(card: CardDto): string {
    const parts: string[] = [];
    if (card.sourceBookTitle) parts.push(card.sourceBookTitle);
    if (card.sourceBookTitle && card.sourceChapter) parts.push($localize`chapter ${card.sourceChapter}:chapter:`);
    if (card.createdAt) {
      const kept = new Date(card.createdAt);
      const recent = Date.now() - kept.getTime() < WEEK_MS;
      const day = new Intl.DateTimeFormat($localize.locale, recent ? {weekday: 'long'} : {day: 'numeric', month: 'long'}).format(kept);
      parts.push(parts.length > 0 ? day : $localize`Kept ${day}:day:`);
    }
    return parts.join(' · ');
  }

  /** What the word is being learned for, in the reader's terms. */
  protected intentNote(card: CardDto): string {
    if (card.learningIntents?.includes('PRODUCE')) return $localize`say it too`;
    const seen = card.iteration ?? 0;
    if (seen > 1) return $localize`seen ${seen}:count: times`;
    return $localize`understand only`;
  }

  protected get keptThisWeek(): number {
    const since = Date.now() - WEEK_MS;
    return this.cards.filter(card => card.createdAt && new Date(card.createdAt).getTime() >= since).length;
  }

  /** "Nine words this week" while the week has any, the whole count when it has none. */
  protected get keptHeading(): string {
    const week = this.keptThisWeek;
    if (week === 1) return $localize`One word this week`;
    if (week > 1) return $localize`${numberWord(week)}:count: words this week`;
    return this.cards.length === 1 ? $localize`1 saved word` : $localize`${this.cards.length}:count: saved words`;
  }

  /** "Four books open": a count of a person's books, said in a word. */
  protected get shelfHeading(): string {
    const open = this.shelfBooks.length;
    return open === 1 ? $localize`One book open` : $localize`${numberWord(open)}:count: books open`;
  }

  protected get allWordsLabel(): string {
    return this.cards.length > 1 ? $localize`All ${this.cards.length}:count: words` : $localize`All saved words`;
  }

  /** The plan in one sentence: what Free covers and how much of it is used, or the member's plan by name. */
  protected get planLine(): string {
    const kept = this.cards.length;
    if (this.userInfo?.premium) {
      return kept === 1
        ? $localize`You’re on ${this.planName}:plan: with 1 saved word in ${this.languageName}:language:.`
        : $localize`You’re on ${this.planName}:plan: with ${kept}:count: saved words in ${this.languageName}:language:.`;
    }
    const covers = $localize`Free covers one language and ${FREE_SAVED_ITEMS_LIMIT}:limit: saved words.`;
    if (kept === 0) return covers;
    const used = kept === 1
      ? $localize`You have kept one, in ${this.languageName}:language:.`
      : $localize`You have kept ${kept}:count:, all in ${this.languageName}:language:.`;
    return `${covers} ${used}`;
  }

  protected progressLabel(book: Book): string {
    if (this.continuePlace) {
      return $localize`chapter ${this.continuePlace.group.number}:chapter: of ${this.continueChapters}:count:`;
    }
    const progress = book.progressPercentage ?? 0;
    if (progress >= 90) return $localize`Almost finished`;
    if (progress >= 50) return $localize`Well underway`;
    return $localize`Your place is saved`;
  }

  /** "Mary Shelley · B2 English"; a book nobody has rated yet says its language alone (W21). */
  protected continueMeta(book: Book): string {
    const level = ratedLevel(book);
    return `${book.author} · ${level ? `${level} ${this.languageName}` : this.languageName}`;
  }

  protected bookAriaLabel(book: Book): string {
    return $localize`${book.title}:title: by ${book.author}:author:`;
  }

  protected progressAriaLabel(book: Book): string {
    return $localize`Reading progress for ${book.title}:title:`;
  }
}
