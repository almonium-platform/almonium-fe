import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {of} from 'rxjs';
import {AppConstants} from '../../app.constants';
import {ReadService} from '../../sections/read/read.service';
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

  it('distinguishes indexed spellings from independent senses', () => {
    const russian = LANGUAGE_CAPABILITIES.find(row => row.code === LanguageCode.RU)!;
    expect(russian.suggestions).toBeGreaterThan(0);
    for (const row of LANGUAGE_CAPABILITIES) {
      expect(row.withOwnSense).withContext(row.code).toBeLessThanOrEqual(row.suggestions);
    }
  });
});

describe('LanguagesComponent', () => {
  let fixture: ComponentFixture<LanguagesComponent>;
  let page: HTMLElement;

  let http: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({imports: [LanguagesComponent], providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
      {provide: ReadService, useValue: {getBooks: () => of([
        {language: 'HU', workSlug: 'boys'}, {language: 'EN', workSlug: 'boys'}, {language: 'EN', workSlug: 'boys'},
      ])}},
    ]}).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LanguagesComponent);
    fixture.detectChanges();
    page = fixture.nativeElement as HTMLElement;
  });

  const studio = () => http.expectOne('https://studio.almonium.com/api/v1/public/languages/');

  it('keeps technical filters unavailable until confirmed and shows outages separately', () => {
    expect(button('Live writer').disabled).toBeTrue();
    const request = studio();
    expect(request.request.withCredentials).toBeFalse();
    request.flush(null, {status: 503, statusText: 'Unavailable'});
    fixture.detectChanges();
    expect(page.textContent).toContain('Studio coverage unavailable');
    expect(page.querySelector('tbody')?.textContent).toContain('Unknown');
    expect(button('spaCy').disabled).toBeTrue();
    expect(button('Books').disabled).toBeFalse();
    page.querySelector<HTMLButtonElement>('tbody th button')!.click();
    fixture.detectChanges();
    expect(page.querySelector('.details')?.textContent).not.toContain('No writer');
  });

  const button = (label: string) => Array.from(page.querySelectorAll<HTMLButtonElement>('button')).find(item => item.textContent.trim().startsWith(label))!;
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
      if (query.trim() === 'PT') expect(rowNames()[0]).toContain('Portuguese');
      else expect(page.querySelector('tbody')?.textContent).toContain('No languages match');
    }
  });

  it('sorts by name when asked', () => {
    const sort = page.querySelector<HTMLSelectElement>('select')!;
    sort.value = 'name';
    sort.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    const names = rowNames();
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(names[0]).toContain('Achinese');
  });

  it('counts works once per language and combines live counts with writer filters', () => {
    http.expectOne(`${AppConstants.PUBLIC_URL}/lexicon/coverage`).flush([{language: 'EN', entries: 641}]);
    studio().flush({HU: {writer: 'trial'}, EN: {writer: 'live'}});
    fixture.detectChanges();
    button('Books').click();
    fixture.detectChanges();
    expect(rowNames().length).toBe(2);
    button('Live writer').click();
    fixture.detectChanges();
    expect(rowNames().length).toBe(1);
    expect(page.querySelector('tbody a')?.textContent.trim()).toBe('1');
    expect(page.querySelector('tbody')?.textContent).toContain('641');
    button('Clear').click();
    fixture.detectChanges();
    expect(rowNames().length).toBe(Object.values(LanguageCode).length);
  });

  it('keeps model support visible when entry counts fail and distinguishes language resources', () => {
    http.expectOne(`${AppConstants.PUBLIC_URL}/lexicon/coverage`).flush(null, {status: 503, statusText: 'Unavailable'});
    studio().flush({
      HU: {model: 'hu_new_model', bookLanguage: true, headwordSource: 'model'},
      HR: {simplemmaCode: 'hbs'},
      JA: {model: 'ja_model', headwordSource: 'tokenizer'},
      ZH: {model: 'zh_model', headwordSource: 'surface'},
      TR: {model: null},
    });
    button('Book analysis').click();
    fixture.detectChanges();
    expect(page.textContent).toContain('Dictionary counts unavailable');
    const row = (name: string) => Array.from(page.querySelectorAll('tbody tr')).find(item => item.querySelector('th')?.textContent?.includes(name))!;
    expect(row('Hungarian').textContent).toContain('hu_new_model');
    expect(row('Croatian').textContent).toContain('hbs');
    expect(row('Japanese').textContent).toContain('SudachiPy');
    expect(row('Chinese').textContent).toContain('Surface form');
    expect(row('Turkish').textContent).not.toContain('spaCy');
    row('Hungarian').querySelector('button')!.click();
    fixture.detectChanges();
    expect(page.querySelector('.details')?.textContent).toContain('No writer');
  });

  it('can show only the languages that have a voice', () => {
    button('Tested voice').click();
    fixture.detectChanges();
    const withVoice = LANGUAGE_CAPABILITIES.filter(row => row.voice.status !== 'none').length;
    expect(rowNames().length).toBe(withVoice);
  });

  it('names the engine and says what it was heard to do', () => {
    button('Speech').click();
    fixture.detectChanges();
    const german = Array.from(page.querySelectorAll('tbody tr')).find(row => row.querySelector('th')?.textContent?.includes('German'))!;
    expect(german.textContent).toContain('Google Chirp 3 HD');
    expect(german.textContent).toContain('Sounds and stress');
  });
});
