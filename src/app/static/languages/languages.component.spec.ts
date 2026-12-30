import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {AppConstants} from '../../app.constants';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {LanguageCode} from '../../models/language.enum';
import {LanguagesComponent} from './languages.component';
import {translations} from './coverage';

const dictionaryUrl = 'https://lexicon.almonium.com/v1/public/lexicon/languages';
const studioUrl = 'https://studio.almonium.com/api/v1/public/languages/';
const meaning = {language: 'en', cefr: 'B1', target: null, senses: 10, examples: 8, notes: 0};
const meanings = [meaning, {...meaning, cefr: 'B2'}, {...meaning, language: 'uk'},
  {...meaning, target: 'uk', senses: 6}, {...meaning, target: 'uk', senses: 0, notes: 2},
  {...meaning, target: 'nl', senses: 3}];

describe('translation coverage', () => {
  it('excludes self pairs and separates explanations from glosses at the requested level', () => {
    const result = translations(meanings, 'A1–B1');
    expect(result.pairs.get('EN:UK')).toEqual({glosses: 6, notes: 2, total: 10});
    expect(result.incoming.get('UK')).toEqual({sources: ['EN'], glosses: 6, notes: 2, total: 10});
    expect(translations(meanings, '').incoming.get('UK')?.total).toBe(20);
  });
});

describe('LanguagesComponent', () => {
  let fixture: ComponentFixture<LanguagesComponent>;
  let page: HTMLElement;
  let http: HttpTestingController;
  const book = {
    language: 'EN', editionSlug: 'one', workSlug: 'boys', editionType: 'original', wordCount: 2300,
    id: 'bc7a5f38-9529-4a57-b91c-33622c033091', title: 'Book', author: 'Author', description: '',
    publicationYear: 1910, coverUrl: null, cefrLevel: 'B1', progressPercentage: null,
    isTranslation: false, hasTranslation: false, hasParallelTranslation: true,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({imports: [LanguagesComponent], providers: [
      provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
    ]}).compileComponents();
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LanguagesComponent);
    fixture.detectChanges();
    page = fixture.nativeElement as HTMLElement;
    http.expectOne(AppConstants.PUBLIC_BOOKS_URL).flush([book, {...book, editionSlug: 'two', editionType: 'adaptation'},
      {...book, editionSlug: 'three', language: 'HU'}]);
    http.expectOne(studioUrl + 'library/').flush({profiles: ['one'], summaries: ['two']});
    http.expectOne(r => r.url.startsWith(AppConstants.PUBLIC_URL + '/lexicon/coverage?at=')).flush([{language: 'EN', entries: 123}]);
    http.expectNone(dictionaryUrl + '/indexes');
    http.expectNone(studioUrl + 'examples/');
    fixture.detectChanges();
  });

  const button = (label: string) => Array.from(page.querySelectorAll<HTMLButtonElement>('button')).find(item => item.textContent.trim().startsWith(label))!;
  const rowNames = () => Array.from(page.querySelectorAll('tbody th'), cell => cell.textContent?.trim() ?? '');
  const row = (name: string) => Array.from(page.querySelectorAll('tbody tr')).find(item => item.querySelector('th')?.textContent?.includes(name))!;
  function load() {
    http.expectOne('http://localhost:8000/api/v1/public/languages/').flush({EN: {writer: 'live', grammar: {'past-simple': 'Past simple', inversion: 'Inversion'}}, UK: {translationTarget: true}, HU: {model: 'hu_new_model'}});
    http.expectOne(dictionaryUrl).flush({writers: ['en'], varieties: [], guides: {}, meanings,
      entries: [{language: 'en', entries: 641, audio: 2, ipa: 20, forms: 4}]});
    fixture.detectChanges();
  }

  it('counts topics and opens the language-specific lessons', () => {
    load();
    const count = row('English').querySelector<HTMLButtonElement>('.topic-count')!;
    expect(count.textContent.trim()).toBe('2');
    count.click();
    fixture.detectChanges();
    expect(row('English').querySelector('.topic-list a')?.getAttribute('href')).toBe('/languages/en/grammar/past-simple');
    expect(page.querySelectorAll('button a').length).toBe(0);
  });

  it('keeps outages distinct from missing coverage', () => {
    expect(button('Live writer').disabled).toBeTrue();
    const request = http.expectOne('http://localhost:8000/api/v1/public/languages/');
    expect(request.request.withCredentials).toBeFalse();
    request.flush(null, {status: 503, statusText: 'Unavailable'});
    http.expectOne(dictionaryUrl).flush(null, {status: 503, statusText: 'Unavailable'});
    fixture.detectChanges();
    expect(page.textContent).toContain('Studio coverage unavailable');
    expect(row('English').textContent).toContain('123');
    expect(page.querySelector('tbody')?.textContent).toContain('Unknown');
    expect(button('spaCy').disabled).toBeTrue();
    expect(button('Books').disabled).toBeFalse();
    expect(button('Glosses').disabled).toBeTrue();
  });

  it('lists all languages, combines live filters and counts each work once', () => {
    load();
    expect(rowNames().length).toBe(Object.values(LanguageCode).length);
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

  it('finds a language by model and distinguishes trial from live support', () => {
    http.expectOne('http://localhost:8000/api/v1/public/languages/').flush({EN: {writer: 'live', grammar: {'past-simple': 'Past simple', inversion: 'Inversion'}}, HU: {model: 'hu_new_model', writer: 'trial', bookLanguage: true}});
    const search = page.querySelector<HTMLInputElement>('input[type=search]')!;
    search.value = 'hu_new_model';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(rowNames().length).toBe(1);
    expect(row('Hungarian').textContent).toContain('HuSpaCy');
    expect(row('Hungarian').textContent).toContain('Trial');
    button('Live writer').click();
    fixture.detectChanges();
    expect(page.querySelector('tbody')?.textContent).toContain('No languages match');
  });

  it('matches current vocabulary profiles to editions and shows examples', () => {
    load();
    button('Library').click();
    fixture.detectChanges();
    expect(row('English').textContent).toContain('50%');
    row('English').querySelector('button')!.click();
    fixture.detectChanges();
    http.expectOne(studioUrl + 'examples/').flush({one: 4});
    http.expectOne(dictionaryUrl + '/indexes').flush([{language: 'en', spellings: 96, mapped: 56, reviewed: 1, suggestions: 54}]);
    fixture.detectChanges();
    expect(page.querySelector('.details')?.textContent).toContain('96 indexed spellings');
    expect(page.querySelector('.details')?.textContent).toContain('4 dictionary examples');
  });

  it('compares active and previous targets and drills into language pairs', () => {
    load();
    button('Translations').click();
    fixture.detectChanges();
    expect(row('Ukrainian').textContent).toContain('Active');
    expect(row('Dutch').textContent).toContain('Published only');
    expect(row('Ukrainian').textContent).toContain('30%');
    button('Language pairs').click();
    fixture.detectChanges();
    const level = page.querySelector<HTMLSelectElement>('.translation-tools select')!;
    level.value = 'A1–B1';
    level.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(row('English').textContent).toContain('60%');
  });

  it('omits zero filters, gaps, columns and detail counts while preserving positive coverage', () => {
    load();
    expect(button('Trial writer')).toBeUndefined();
    expect(page.querySelector('option[value="audio"]')).toBeNull();
    expect(page.querySelector('option[value="lemma"]')).toBeNull();
    expect(page.querySelector('option[value="models"]')).not.toBeNull();
    button('Library').click();
    fixture.detectChanges();
    expect(page.querySelector('thead')?.textContent).not.toContain('Translations');
    expect(row('Hungarian').textContent).not.toContain('0%');
    row('English').querySelector('button')!.click();
    fixture.detectChanges();
    http.expectOne(studioUrl + 'examples/').flush({});
    http.expectOne(dictionaryUrl + '/indexes').flush([]);
    fixture.detectChanges();
    const details = page.querySelector('.details')?.textContent;
    expect(details).not.toContain('dictionary examples from books');
    expect(details).not.toContain('verified audio');
    expect(details).toContain('20 entries with IPA');
    expect(details).toContain('4 entries with other forms');
  });

  it('never offers verification metrics even when the service reports clips', () => {
    load();
    for (const view of ['Overview', 'Dictionary', 'Speech']) {
      button(view).click();
      fixture.detectChanges();
      expect(page.textContent?.toLowerCase()).not.toContain('verified');
      expect(page.querySelector('thead')?.textContent).not.toContain('Entries with audio');
    }
    expect(page.querySelector('thead')?.textContent).toContain('Audio production');
  });

  it('finds languages with translations but no dictionary entries', () => {
    load();
    const gaps = page.querySelectorAll('select')[1];
    gaps.value = 'entries';
    gaps.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(rowNames().length).toBe(2);
    expect(rowNames().join(' ')).toContain('Dutch');
  });
});
