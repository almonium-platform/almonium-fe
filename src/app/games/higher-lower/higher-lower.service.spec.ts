import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';
import {HigherLowerService} from './higher-lower.service';

describe('HigherLowerService', () => {
  let service: HigherLowerService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    service = TestBed.inject(HigherLowerService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('asks for a batch of words in the language played, with meanings in the fluent one', () => {
    let words: unknown;
    service.words(LanguageCode.DE, LanguageCode.UK).subscribe(result => words = result);

    const request = http.expectOne(`${AppConstants.PUBLIC_URL}/play/higher-lower/DE/words?fluent=UK`);
    request.flush([{headword: 'Heimat', gloss: null, perMillion: 40, rank: 2300}]);

    expect(words).toEqual([{headword: 'Heimat', gloss: null, perMillion: 40, rank: 2300}]);
  });

  it('sends the session cookie when it reads and records the best runs', () => {
    let bests: unknown;
    let result: unknown;
    service.bests().subscribe(value => bests = value);
    service.record(LanguageCode.DE, 6).subscribe(value => result = value);

    const read = http.expectOne(`${AppConstants.API_URL}/play/higher-lower/bests`);
    expect(read.request.withCredentials).toBeTrue();
    read.flush([{language: 'DE', best: 6}]);
    const write = http.expectOne(`${AppConstants.API_URL}/play/higher-lower/bests/DE`);
    expect(write.request.method).toBe('PUT');
    expect(write.request.withCredentials).toBeTrue();
    expect(write.request.body).toEqual({length: 6});
    write.flush({best: 6, previousBest: null});

    expect(bests).toEqual({DE: 6});
    expect(result).toEqual({best: 6, previousBest: null});
  });
});
