import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {ComponentFixture, TestBed} from '@angular/core/testing';
import {provideRouter} from '@angular/router';
import {AppConstants} from '../../app.constants';
import {LexiconApiComponent} from './lexicon-api.component';

describe('LexiconApiComponent coverage', () => {
  let fixture: ComponentFixture<LexiconApiComponent>;
  let http: HttpTestingController;
  const texts = (selector: string) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll(selector)].map(node => node.textContent?.trim());

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [LexiconApiComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(LexiconApiComponent);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  const asked = () => http.expectOne(`${AppConstants.PUBLIC_URL}/lexicon/coverage`);

  it('draws what the dictionary counts, and keeps a language of a few entries out of the bars', () => {
    asked().flush([
      {language: 'IT', entries: 3384}, {language: 'EN', entries: 25799}, {language: 'RU', entries: 310},
    ]);
    fixture.detectChanges();

    expect(texts('.bar-row > a')).toEqual(['English', 'Italian']);
    expect(texts('.count')).toEqual(['25.7k', '3.3k']);
    expect(texts('.early a')).toEqual(['Russian (310)']);
  });

  it('moves a language from early to the bars when it has grown', () => {
    asked().flush([{language: 'EN', entries: 25799}, {language: 'JA', entries: 1000}]);
    fixture.detectChanges();

    expect(texts('.count')).toEqual(['25.7k', '1.0k']);
    expect(texts('.early')).toEqual([]);
    expect(texts('.bar-row > a')).toEqual(['English', 'Japanese']);
  });

  it('links every published language even when none has reached 1,000 entries', () => {
    asked().flush([{language: 'NL', entries: 999}, {language: 'PL', entries: 0}, {language: 'UK', entries: 1}]);
    fixture.detectChanges();

    expect(texts('.bar-row')).toEqual([]);
    expect(texts('.early a')).toEqual(['Dutch (999)', 'Ukrainian (1)']);
    expect((fixture.nativeElement as HTMLElement).querySelector('.early a')?.getAttribute('href')).toBe('/dictionary/nl');
  });

  it('adds a new language to the chart without a language list', () => {
    asked().flush([{language: 'PL', entries: 1000}, {language: 'KO', entries: 999}]);
    fixture.detectChanges();

    expect(texts('.bar-row > a')).toEqual(['Polish']);
    expect((fixture.nativeElement as HTMLElement).querySelector('.bar-row a')?.getAttribute('href')).toBe('/dictionary/pl');
    expect(texts('.early a')).toEqual(['Korean (999)']);
  });

  it('leaves the section out when the counts do not come', () => {
    asked().flush(null, {status: 502, statusText: 'Bad Gateway'});
    fixture.detectChanges();

    expect(texts('.coverage')).toEqual([]);
  });
});
