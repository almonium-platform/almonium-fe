import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {of} from 'rxjs';
import {HigherLowerService} from '../../games/higher-lower/higher-lower.service';
import {SpellStatus, SpellTheSoundService} from '../../games/spell-the-sound/spell-the-sound.service';
import {CardDto} from '../../models/card.model';
import {LanguageCode} from '../../models/language.enum';
import {UserInfo} from '../../models/userinfo.model';
import {CardService} from '../../services/card.service';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {UserInfoService} from '../../services/user-info.service';
import {PlayComponent} from './play.component';

describe('PlayComponent', () => {
  async function render(cards: CardDto[], spell: SpellStatus) {
    const cardService = jasmine.createSpyObj<CardService>('CardService', ['getCardsInLanguage']);
    cardService.getCardsInLanguage.and.returnValue(of(cards));
    await TestBed.configureTestingModule({
      imports: [PlayComponent],
      providers: [
        provideRouter([]),
        {provide: CardService, useValue: cardService},
        {provide: HigherLowerService, useValue: {bests: () => of({})}},
        {provide: SpellTheSoundService, useValue: {status: () => of(spell)}},
        {provide: TargetLanguageDropdownService, useValue: {currentLanguage$: of(LanguageCode.EN)}},
        {provide: UserInfoService, useValue: {loadUserInfo: () => of({} as UserInfo)}},
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(PlayComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function spellRow(element: HTMLElement): HTMLElement | undefined {
    return [...element.querySelectorAll<HTMLElement>('.game-row')].find(row => row.textContent.includes('Spell the sound'));
  }

  it('offers Spell the sound when the deck has enough words for a round', async () => {
    const element = await render([], {supported: true, variety: 'en-GB', words: 14, needed: 10});

    expect(spellRow(element)?.querySelector('a')?.getAttribute('href')).toBe('/play/spell-the-sound');
    expect(spellRow(element)?.textContent).toContain('10 words · about 3 minutes');
  });

  it('says how many more words Spell the sound needs, and leaves it out where it cannot be played', async () => {
    const short = await render([], {supported: true, variety: 'en-GB', words: 4, needed: 10});

    expect(spellRow(short)?.textContent).toContain('You have 4');
    expect(spellRow(short)?.textContent).toContain('6 more to go');
    expect(spellRow(short)?.querySelector('a')?.getAttribute('href')).toBe('/read');

    TestBed.resetTestingModule();
    const unsupported = await render([], {supported: false, variety: null, words: 0, needed: 10});

    expect(spellRow(unsupported)).toBeUndefined();
  });

  it('personalizes the page with the active words in the selected language', async () => {
    const cards: CardDto[] = [
      {entry: 'eins', language: 'DE', translations: [], activeLearning: true},
      {entry: 'zwei', language: 'DE', translations: []},
      {entry: 'drei', language: 'DE', translations: [], activeLearning: false},
    ];
    const cardService = jasmine.createSpyObj<CardService>('CardService', ['getCardsInLanguage']);
    cardService.getCardsInLanguage.and.returnValue(of(cards));

    await TestBed.configureTestingModule({
      imports: [PlayComponent],
      providers: [
        provideRouter([]),
        {provide: CardService, useValue: cardService},
        {provide: HigherLowerService, useValue: {bests: () => of({DE: 6, FR: 2})}},
        {provide: SpellTheSoundService, useValue: {status: () => of({supported: false, variety: null, words: 0, needed: 10})}},
        {
          provide: TargetLanguageDropdownService,
          useValue: {currentLanguage$: of(LanguageCode.DE)},
        },
        {
          provide: UserInfoService,
          useValue: {loadUserInfo: () => of({} as UserInfo)},
        },
      ],
    }).compileComponents();

    const fixture = TestBed.createComponent(PlayComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(cardService.getCardsInLanguage.calls.mostRecent().args[0]).toBe(LanguageCode.DE);
    expect(element.querySelector('h1')?.textContent).toContain('Another way through your words');
    expect(element.querySelector('.primary-action')?.textContent).toContain('Try a sample grid');
    expect(element.querySelector('a[href="/play/passage"]')).toBeTruthy();
    expect(element.textContent).toContain('German vocabulary');
    expect(element.querySelector('.quiet-game small')?.textContent).toContain('Best run: 6');
  });
});
