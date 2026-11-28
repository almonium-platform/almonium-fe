import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {of} from 'rxjs';
import {LanguageCode} from '../../models/language.enum';
import {UserInfo} from '../../models/userinfo.model';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {UserInfoService} from '../../services/user-info.service';
import {HigherLowerWord} from './higher-lower-rules';
import {HigherLowerService} from './higher-lower.service';
import {HigherLowerComponent} from './higher-lower.component';

const WORDS: HigherLowerWord[] = [
  ['Zeit', 1400], ['Angst', 130], ['Zweifel', 60], ['Brücke', 45], ['Heimat', 40], ['Sehnsucht', 18],
  ['Schmetterling', 6], ['Heimweh', 3], ['Ufer', 25], ['Wolke', 12], ['Kerze', 8], ['Faden', 4.5], ['Dachs', 1.4],
].map(([headword, perMillion]) => ({headword: headword as string, gloss: `${headword} gloss`, perMillion: perMillion as number, rank: 100}));

describe('HigherLowerComponent', () => {
  let game: jasmine.SpyObj<HigherLowerService>;

  async function render(user: UserInfo | null) {
    game = jasmine.createSpyObj<HigherLowerService>('HigherLowerService', ['words', 'bests', 'record']);
    game.words.and.returnValue(of(WORDS));
    game.bests.and.returnValue(of({DE: 5}));
    game.record.and.returnValue(of({best: 5, previousBest: 5}));
    spyOn(window, 'matchMedia').and.returnValue({matches: true} as MediaQueryList);
    await TestBed.configureTestingModule({
      imports: [HigherLowerComponent],
      providers: [
        provideRouter([]),
        {provide: HigherLowerService, useValue: game},
        {provide: TargetLanguageDropdownService, useValue: {currentLanguage$: of(LanguageCode.DE)}},
        {provide: UserInfoService, useValue: {loadUserInfo: () => of(user)}},
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(HigherLowerComponent);
    fixture.detectChanges();
    return fixture;
  }

  function answerCorrectly(element: HTMLElement): void {
    const figure = Number(element.querySelector('.pair-figure .figure')!.textContent.replace(/,/g, ''));
    const placing = element.querySelector('.placing .word')!.textContent.trim();
    const higher = WORDS.find(word => word.headword === placing)!.perMillion > figure;
    (element.querySelectorAll('.choice')[higher ? 0 : 1] as HTMLButtonElement).click();
  }

  it('asks about a pair, reveals the figure, and goes on after a right answer', async () => {
    const fixture = await render({fluentLangs: [LanguageCode.UK]} as UserInfo);
    const element = fixture.nativeElement as HTMLElement;

    expect(game.words.calls.mostRecent().args).toEqual([LanguageCode.DE, LanguageCode.UK]);
    expect(element.querySelector('.tally')?.textContent).toContain('best 5');
    expect(element.querySelector('.blank')).not.toBeNull();
    expect(element.querySelector('.question')?.textContent).toContain('used more often than');

    answerCorrectly(element);
    fixture.detectChanges();

    expect(element.querySelector('.chip-right')?.textContent).toContain('Right');
    expect(element.querySelector('.ratio')?.textContent).toContain('as often as');
    expect(element.querySelector('.frequency')?.textContent).toContain('most common German word');
    expect(element.querySelector('.progress')?.textContent).toContain('German · run of 1');

    element.querySelector<HTMLButtonElement>('.verdict .primary-action')!.click();
    fixture.detectChanges();
    expect(element.querySelector('.blank')).not.toBeNull();
  });

  it('ends the run on a miss, lists the words most used first, and records the run', async () => {
    const fixture = await render({fluentLangs: [LanguageCode.UK]} as UserInfo);
    const element = fixture.nativeElement as HTMLElement;

    answerCorrectly(element);
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('.verdict .primary-action')!.click();
    fixture.detectChanges();
    // Answer the second pair wrongly.
    const figure = Number(element.querySelector('.pair-figure .figure')!.textContent.replace(/,/g, ''));
    const placing = element.querySelector('.placing .word')!.textContent.trim();
    const higher = WORDS.find(word => word.headword === placing)!.perMillion > figure;
    (element.querySelectorAll('.choice')[higher ? 1 : 0] as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(element.querySelector('.verdict .chip-missed')).not.toBeNull();
    expect(element.querySelector('.verdict .note')?.textContent).toContain('The run ends at 1.');
    element.querySelector<HTMLButtonElement>('.verdict .primary-action')!.click();
    fixture.detectChanges();

    expect(element.querySelector('.score h2')?.textContent).toContain('Run of 1');
    const figures = Array.from(element.querySelectorAll('.row-figure')).map(cell => Number(cell.textContent.replace(/,/g, '')));
    expect(figures.length).toBe(3);
    expect([...figures].sort((a, b) => b - a)).toEqual(figures);
    expect(element.querySelectorAll('.run-row .chip-missed').length).toBe(1);
    expect(game.record.calls.mostRecent().args).toEqual([LanguageCode.DE, 1]);
    expect(element.querySelector('.score p')?.textContent).toContain('Your best in German is 5.');
  });

  it('lets a guest play without a best and without recording', async () => {
    const fixture = await render(null);
    const element = fixture.nativeElement as HTMLElement;

    expect(game.words.calls.mostRecent().args).toEqual([LanguageCode.DE, null]);
    expect(game.bests.calls.count()).toBe(0);
    expect(element.querySelector('.tally')).toBeNull();
    answerCorrectly(element);
    fixture.detectChanges();
    expect(element.querySelector('.chip-right')).not.toBeNull();
  });
});
