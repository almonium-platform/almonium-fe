import {ComponentFixture, TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {LanguageCode} from '../../models/language.enum';
import {LANGUAGE_CAPABILITIES} from './language-capabilities';
import {LanguagesComponent} from './languages.component';

describe('language capabilities', () => {
  it('has exactly one row for every language the app lists', () => {
    const codes = LANGUAGE_CAPABILITIES.map(row => row.code);
    expect(codes.length).toBe(Object.values(LanguageCode).length);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('never claims a voice follows IPA without naming the engine that was heard', () => {
    for (const row of LANGUAGE_CAPABILITIES) {
      if (row.ipaMatch !== 'untested') {
        expect(row.voice.engine).withContext(row.code).toBeDefined();
      } else {
        expect(row.voice.status).withContext(row.code).toBe('none');
      }
    }
  });

  it('keeps the trial engine distinct from published audio clips', () => {
    const english = LANGUAGE_CAPABILITIES.find(row => row.code === LanguageCode.EN)!;
    expect(english.voice.status).toBe('ready');
    expect(english.recordedAudio).toBeTrue();
  });

  it('distinguishes an indexed language, existing entries and a writer', () => {
    const russian = LANGUAGE_CAPABILITIES.find(row => row.code === LanguageCode.RU)!;
    expect(russian.suggestions).toBeGreaterThan(0);
    expect(russian.headwords).toBeGreaterThan(0);
    expect(russian.premiumRequests).toBeFalse();
    expect(LANGUAGE_CAPABILITIES.filter(row => row.premiumRequests).length).toBe(6);
    const trials = LANGUAGE_CAPABILITIES.filter(row => row.trialWriter);
    expect(trials.map(row => row.code).sort()).toEqual([LanguageCode.JA, LanguageCode.KO, LanguageCode.NL, LanguageCode.PL, LanguageCode.ZH]);
    expect(trials.every(row => !row.premiumRequests)).toBeTrue();
    expect(LANGUAGE_CAPABILITIES.filter(row => row.bookLanguage).length).toBe(35);
    for (const row of LANGUAGE_CAPABILITIES) {
      expect(row.withOwnSense).withContext(row.code).toBeLessThanOrEqual(row.suggestions);
    }
  });
});

describe('LanguagesComponent', () => {
  let fixture: ComponentFixture<LanguagesComponent>;
  let page: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({imports: [LanguagesComponent], providers: [provideRouter([])]}).compileComponents();
    fixture = TestBed.createComponent(LanguagesComponent);
    fixture.detectChanges();
    page = fixture.nativeElement as HTMLElement;
  });

  const rowNames = () => Array.from(page.querySelectorAll('tbody th'), cell => cell.textContent?.trim() ?? '');

  it('lists every language, largest first', () => {
    expect(rowNames().length).toBe(Object.values(LanguageCode).length);
    expect(rowNames()[0]).toContain('Chinese');
  });

  it('finds a language by code and explains an empty result', () => {
    const search = page.querySelector<HTMLInputElement>('input[type=search]')!;
    for (const query of [' PT ', 'no such language']) {
      search.value = query;
      search.dispatchEvent(new Event('input'));
      fixture.detectChanges();
      if (query.trim() === 'PT') expect(rowNames().some(name => name.includes('Portuguese'))).toBeTrue();
      else expect(page.querySelector('tbody')?.textContent).toContain('No languages match');
    }
  });

  it('sorts by name when asked', () => {
    const byName = Array.from(page.querySelectorAll<HTMLButtonElement>('.sort button')).find(button => button.textContent.trim() === 'Name')!;
    byName.click();
    fixture.detectChanges();
    const names = rowNames();
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(names[0].startsWith('A')).toBeTrue();
    expect(byName.getAttribute('aria-pressed')).toBe('true');
  });

  it('can show only the languages that have a voice', () => {
    const filter = page.querySelector<HTMLInputElement>('.filter input')!;
    filter.click();
    fixture.detectChanges();
    const withVoice = LANGUAGE_CAPABILITIES.filter(row => row.voice.status !== 'none').length;
    expect(rowNames().length).toBe(withVoice);
    expect(page.querySelectorAll('tbody .status.none').length).toBeLessThan(rowNames().length * 4);
  });

  it('names the engine and says what it was heard to do', () => {
    const german = Array.from(page.querySelectorAll('tbody tr')).find(row => row.querySelector('th')?.textContent?.includes('German'))!;
    expect(german.textContent).toContain('Live');
    Array.from(page.querySelectorAll<HTMLButtonElement>('button')).find(button => button.textContent.trim() === 'Speech and reading')!.click();
    fixture.detectChanges();
    expect(german.textContent).toContain('Google Chirp 3 HD');
    expect(german.textContent).toContain('Sounds and stress');
  });
});
