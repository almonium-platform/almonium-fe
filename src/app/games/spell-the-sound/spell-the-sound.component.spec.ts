import {TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {of} from 'rxjs';
import {LanguageCode} from '../../models/language.enum';
import {TargetLanguageDropdownService} from '../../services/target-language-dropdown.service';
import {spellWord} from './spell-the-sound-rules.spec';
import {SpellTheSoundComponent} from './spell-the-sound.component';
import {SpellStatus, SpellTheSoundService} from './spell-the-sound.service';

describe('SpellTheSoundComponent', () => {
  let game: jasmine.SpyObj<SpellTheSoundService>;

  const WORDS = [
    spellWord(),
    spellWord({itemId: 'item-2', ipa: '/ˈɹetʃ/', accepted: ['wretch'], meaning: 'a miserable or despised person',
      cells: [{letters: 'wr', sound: 'ˈɹ', unusual: true}, {letters: 'e', sound: 'e', unusual: false}, {letters: 'tch', sound: 'tʃ', unusual: false}],
      context: null, contextWord: null, homophones: [{word: 'retch', meaning: 'to make the sound of vomiting'}]}),
  ];

  async function render(status: SpellStatus = {supported: true, variety: 'en-GB', words: 12, needed: 10}) {
    try {
      localStorage.removeItem('spell-the-sound.mode.EN');
      localStorage.setItem('spell-the-sound.say-after', 'off');
    } catch {
      // Storage blocked: defaults apply.
    }
    game = jasmine.createSpyObj<SpellTheSoundService>('SpellTheSoundService', ['status', 'round', 'answer']);
    game.status.and.returnValue(of(status));
    game.round.and.returnValue(of({variety: 'en-GB', words: WORDS}));
    game.answer.and.callFake((_id, _answer, secondTry, hints) =>
      of({grade: secondTry || hints.length ? 'HARD' : 'GOOD', right: true}));
    await TestBed.configureTestingModule({
      imports: [SpellTheSoundComponent],
      providers: [
        provideRouter([]),
        {provide: SpellTheSoundService, useValue: game},
        {provide: TargetLanguageDropdownService, useValue: {currentLanguage$: of(LanguageCode.EN)}},
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(SpellTheSoundComponent);
    fixture.detectChanges();
    return fixture;
  }

  function type(element: HTMLElement, text: string): void {
    const input = element.querySelector<HTMLInputElement>('.spelling')!;
    input.value = text;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new KeyboardEvent('keydown', {key: 'Enter'}));
  }

  function button(element: HTMLElement, label: string): HTMLButtonElement {
    return [...element.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent.includes(label))!;
  }

  it('plays a word By eye: a miss clears the field, a hint makes it Hard, the reveal lays the spelling over the sound', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelector('.card-title')?.textContent).toContain('Read the sound, type the word');
    expect(element.querySelector('.progress')?.textContent).toContain('English · British');
    button(element, 'Start').click();
    fixture.detectChanges();

    expect(element.querySelector('.ipa')?.textContent).toContain('/ˈkɒnʃəns/');
    expect(element.querySelector('.meaning')).toBeNull();
    expect(element.querySelector('.hint-note')?.textContent).toContain('A hint lowers the grade.');

    type(element, 'concience');
    fixture.detectChanges();
    expect(element.querySelector('.miss')?.textContent).toContain('Not concience. One more try.');
    expect(element.querySelector<HTMLInputElement>('.spelling')!.value).toBe('');

    button(element, 'Meaning').click();
    fixture.detectChanges();
    expect(element.querySelector('.meaning')?.textContent).toContain('the inner sense of right and wrong');
    expect(element.querySelector('.hint-note')?.textContent).toContain('Hint used. This one counts as Hard.');

    type(element, 'Conscience');
    fixture.detectChanges();

    expect(game.answer.calls.mostRecent().args).toEqual(['item-1', 'Conscience', true, ['meaning']]);
    expect(element.querySelector('.chip-right')?.textContent).toContain('Right');
    expect(element.textContent).toContain('Counted as Hard: you had help.');
    const cells = [...element.querySelectorAll('.cell')];
    expect(cells.map(cell => cell.querySelector('.letters')?.textContent).join('')).toBe('conscience');
    expect(element.querySelector('.cell.unusual .letters')?.textContent).toBe('sci');
    expect(element.querySelector('.context b')?.textContent).toBe('conscience');
    expect(element.querySelector('.context figcaption')?.textContent).toContain('Frankenstein · chapter 9');
  });

  it('shows a homophone’s meaning for free and does not count the other word as a try', async () => {
    const fixture = await render();
    const element = fixture.nativeElement as HTMLElement;
    button(element, 'Start').click();
    fixture.detectChanges();
    type(element, 'conscience');
    fixture.detectChanges();
    button(element, 'Next word').click();
    fixture.detectChanges();

    expect(element.querySelector('.meaning')?.textContent).toContain('a miserable or despised person');
    expect(button(element, 'Meaning')).toBeUndefined();

    type(element, 'retch');
    fixture.detectChanges();
    expect(element.querySelector('.nudge')?.textContent).toContain('retch sounds the same. This is the other one.');
    expect(element.querySelector('.miss')).toBeNull();

    type(element, 'wretch');
    fixture.detectChanges();
    expect(game.answer.calls.mostRecent().args).toEqual(['item-2', 'wretch', false, []]);
    expect(element.textContent).toContain('Counted as Good.');
    expect(element.textContent).toContain('Sounds the same: retch, to make the sound of vomiting');

    button(element, 'See the round').click();
    fixture.detectChanges();
    expect(element.querySelector('.score h2')?.textContent).toContain('2 of 2 spelled');
    expect(element.querySelectorAll('.result-row').length).toBe(2);
  });

  it('ends a word after two misses and shows what was typed', async () => {
    const fixture = await render();
    game.answer.and.returnValue(of({grade: 'AGAIN', right: false}));
    const element = fixture.nativeElement as HTMLElement;
    button(element, 'Start').click();
    fixture.detectChanges();
    type(element, 'concience');
    fixture.detectChanges();
    type(element, 'consience');
    fixture.detectChanges();

    expect(element.querySelector('.chip-missed')?.textContent).toContain('Missed');
    expect(element.querySelector('.typed s')?.textContent).toBe('consience');
    expect(element.textContent).toContain('Counted as Again. It comes back in review today.');
  });

  it('says how many more words a round needs instead of padding it', async () => {
    const fixture = await render({supported: true, variety: 'en-GB', words: 4, needed: 10});
    const element = fixture.nativeElement as HTMLElement;

    expect(game.round.calls.count()).toBe(0);
    expect(element.textContent).toContain('You have 4');
    expect(element.querySelector('a.text-action')?.getAttribute('href')).toBe('/read');
  });
});
