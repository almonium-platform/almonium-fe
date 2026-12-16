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

    expect(texts('.bar-row > span:first-child')).toEqual(['English', 'Italian']);
    expect(texts('.count')).toEqual(['25.7k', '3.3k']);
    expect(texts('.early span')).toEqual(['Ukrainian', 'Russian', 'Japanese']);
  });

  it('moves a language from early to the bars when it has grown', () => {
    asked().flush([{language: 'EN', entries: 25799}, {language: 'JA', entries: 1000}]);
    fixture.detectChanges();

    expect(texts('.count')).toEqual(['25.7k', '1.0k']);
    expect(texts('.early span')).toEqual(['Ukrainian', 'Russian']);
  });

  it('leaves the section out when the counts do not come', () => {
    asked().flush(null, {status: 502, statusText: 'Bad Gateway'});
    fixture.detectChanges();

    expect(texts('.coverage')).toEqual([]);
  });
});
