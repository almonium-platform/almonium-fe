import {EmblemComponent} from '../../shared/emblem/emblem.component';
import {Component, OnDestroy, OnInit, inject, ChangeDetectionStrategy} from '@angular/core';
import {RouterLink} from '@angular/router';
import {combineLatest, of, Subject} from 'rxjs';
import {catchError, switchMap, takeUntil} from 'rxjs/operators';
import {HigherLowerService} from '../../games/higher-lower/higher-lower.service';
import {SpellStatus, SpellTheSoundService} from '../../games/spell-the-sound/spell-the-sound.service';
import {CardDto} from '../../models/card.model';
import {LanguageCode} from '../../models/language.enum';
import {CardService} from '../../services/card.service';
import {LanguageNameService} from '../../services/language-name.service';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {UserInfoService} from '../../services/user-info.service';

@Component({
  selector: 'app-play',
  templateUrl: './play.component.html',
  imports: [EmblemComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./play.component.less'],
})
export class PlayComponent implements OnInit, OnDestroy {
  private readonly userInfoService = inject(UserInfoService);
  private readonly languageService = inject(TargetLanguageDropdownService);
  private readonly languageNames = inject(LanguageNameService);
  private readonly cardService = inject(CardService);
  private readonly higherLower = inject(HigherLowerService);
  private readonly spellTheSound = inject(SpellTheSoundService);
  private readonly destroy$ = new Subject<void>();

  protected selectedLanguage = LanguageCode.EN;
  protected cards: CardDto[] = [];
  protected signedIn = false;
  protected loading = true;
  protected loadError = false;
  /** The longest Higher or Lower run in the selected language; null before the first one, and for a guest. */
  protected higherLowerBest: number | null = null;
  /** Spell the sound in the selected language; null for a guest, while loading, or when it could not be read. */
  protected spellStatus: SpellStatus | null = null;

  ngOnInit(): void {
    combineLatest([
      this.userInfoService.loadUserInfo(),
      this.languageService.currentLanguage$,
    ]).pipe(
      switchMap(([user, language]) => {
        this.signedIn = user !== null;
        this.selectedLanguage = language;
        this.loading = this.signedIn;
        this.loadError = false;

        this.spellStatus = null;
        if (!user) {
          return of([[] as CardDto[], {}, null] as const);
        }

        return combineLatest([
          this.cardService.getCardsInLanguage(language).pipe(
            catchError(() => {
              this.loadError = true;
              return of([] as CardDto[]);
            }),
          ),
          this.higherLower.bests().pipe(catchError(() => of({}))),
          this.spellTheSound.status(language).pipe(catchError(() => of(null))),
        ]);
      }),
      takeUntil(this.destroy$),
    ).subscribe(([cards, bests, spell]) => {
      this.cards = cards;
      this.spellStatus = spell;
      this.higherLowerBest = (bests as Partial<Record<LanguageCode, number>>)[this.selectedLanguage] ?? null;
      this.loading = false;
    });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  protected get languageName(): string {
    return this.languageNames.getLanguageName(this.selectedLanguage);
  }

  protected get deckWordCount(): number {
    return this.cards.filter(card => card.activeLearning !== false).length;
  }

  /** Signed in, with too few qualifying words for a round (design T5). */
  protected get spellShort(): boolean {
    return this.spellStatus !== null && this.spellStatus.words < this.spellStatus.needed;
  }

  protected get spellToGo(): number {
    return this.spellStatus ? Math.max(0, this.spellStatus.needed - this.spellStatus.words) : 0;
  }

  protected get crosswordAction(): string {
    return this.signedIn && !this.loading && this.deckWordCount < 6
      ? $localize`Try a sample grid`
      : $localize`Open grid`;
  }
}
