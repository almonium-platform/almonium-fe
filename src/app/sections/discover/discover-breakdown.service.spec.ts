import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {HttpClient, provideHttpClient} from '@angular/common/http';
import {TestBed, fakeAsync, tick} from '@angular/core/testing';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';
import {resolveContext, DiscoverBreakdown, DiscoverBreakdownService} from './discover-breakdown.service';

describe('DiscoverBreakdownService', () => {
  it('keeps translation cache reads separate from buying a whole passage', () => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    const http = TestBed.inject(HttpTestingController);
    const service = TestBed.inject(DiscoverBreakdownService);
    const sentences = ['I sat on the bank.', 'The bank was closed.'];
    const passage = {language: LanguageCode.EN, sentences: sentences.map(text => ({text, notes: [], translation: null}))};
    service.translatePassage(passage, LanguageCode.UK, false).subscribe(lines => expect(lines).toEqual([]));
    const cached = http.expectOne(`${AppConstants.PUBLIC_URL}/discover/translate/EN/UK`);
    expect(cached.request.body).toEqual(sentences);
    cached.flush({lines: []});
    service.translatePassage(passage, LanguageCode.UK, true).subscribe(lines => expect(lines.length).toBe(2));
    const paid = http.expectOne(`${AppConstants.API_URL}/discover/translate/EN/UK`);
    expect(paid.request.withCredentials).toBeTrue();
    expect(paid.request.body).toEqual(sentences);
    paid.flush({lines: ['Я сидів на березі.', 'Банк був зачинений.']});
    http.verify();
  });

  it('reads distinct matched sense IDs in one batch and keeps right-to-left alternatives together', () => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    const http = TestBed.inject(HttpTestingController);
    const rows = ['shore', 'finance', 'shore', 'unknown'].map(senseId => ({
      text: 'bank', unit: {headword: 'bank', status: senseId === 'unknown' ? 'uncertain' as const : 'matched' as const,
        senseId, parts: []},
    }));
    const passage = {language: LanguageCode.EN, sentences: [{text: 'bank', translation: null, rows, notes: []}]};
    let lines: Map<string, string> | undefined;
    TestBed.inject(DiscoverBreakdownService).translations(passage, LanguageCode.AR).subscribe(result => lines = result);
    const request = http.expectOne(`${AppConstants.PUBLIC_URL}/discover/translations/EN/AR`);
    expect(request.request.body).toEqual(['shore', 'finance']);
    request.flush({finance: ['بنك', 'مصرف'], shore: ['ضفة']});
    expect(lines?.get('shore')).toBe('ضفة');
    expect(lines?.get('finance')).toBe('بنك، مصرف');
    http.verify();
  });

  it('keeps the selected component across premium polls', fakeAsync(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    const http = TestBed.inject(HttpTestingController);
    resolveContext(TestBed.inject(HttpClient), LanguageCode.EN, 'Turn it down.', 'down', 8).subscribe();
    for (const status of ['pending', 'completed']) {
      const req = http.expectOne(`${AppConstants.API_URL}/discover/resolve/EN`);
      expect(req.request.body).toEqual({text: 'Turn it down.', entry: 'down', wordStart: 8});
      expect(req.request.withCredentials).toBeTrue();
      req.flush({status});
      tick(2000);
    }
    http.verify();
  }));

  it('keeps checking an accepted whole text across a dropped connection and a gateway error', fakeAsync(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    const http = TestBed.inject(HttpTestingController);
    const url = `${AppConstants.API_URL}/discover/resolve/EN`;
    const text = 'I sat on the river bank opposite the bank where I keep my money';
    let completed = false;
    TestBed.inject(DiscoverBreakdownService).breakdown(text, LanguageCode.EN, true).subscribe(() => completed = true);
    http.expectOne(url).flush({status: 'pending'});
    tick(2000);
    http.expectOne(url).error(new ProgressEvent('error'));
    tick(1000);
    http.expectOne(url).flush(null, {status: 502, statusText: 'Bad Gateway'});
    tick(2000);
    const recovered = http.expectOne(url);
    expect(recovered.request.body).toEqual({text});
    recovered.flush({status: 'completed', sentences: [{text, units: []}]});
    expect(completed).toBeTrue();
    http.verify();
  }));

  it('stops on a denied poll instead of retrying it', fakeAsync(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    const http = TestBed.inject(HttpTestingController);
    const url = `${AppConstants.API_URL}/discover/resolve/EN`;
    let denied = false;
    resolveContext(TestBed.inject(HttpClient), LanguageCode.EN, 'A bank.').subscribe({error: () => denied = true});
    http.expectOne(url).flush({status: 'pending'});
    tick(2000);
    http.expectOne(url).flush(null, {status: 403, statusText: 'Forbidden'});
    expect(denied).toBeTrue();
    http.verify();
  }));

  it('picks up a late answer from the public cache without reserving another trial', fakeAsync(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    const http = TestBed.inject(HttpTestingController);
    let completed = false;
    resolveContext(TestBed.inject(HttpClient), LanguageCode.EN, 'bank and bank', 'bank', 9)
      .subscribe(() => completed = true);
    const signed = http.expectOne(`${AppConstants.API_URL}/discover/resolve/EN`);
    tick(119000);
    signed.flush({status: 'pending'});
    tick(2000);
    const cache = `${AppConstants.PUBLIC_URL}/discover/resolve/EN`;
    const late = http.expectOne(cache);
    expect(late.request.body).toEqual({text: 'bank and bank', entry: 'bank', wordStart: 9});
    late.flush({status: 'unresolved'});
    tick(5000);
    http.expectOne(cache).flush({status: 'completed'});
    expect(completed).toBeTrue();
    http.verify();
  }));

  it('opens an uncached sentence without starting a paid job', () => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    const http = TestBed.inject(HttpTestingController);
    let result: DiscoverBreakdown | undefined;
    TestBed.inject(DiscoverBreakdownService).breakdown('Read it.', LanguageCode.EN).subscribe(value => result = value);
    http.expectOne(`${AppConstants.PUBLIC_URL}/discover/resolve/EN`).flush({status: 'unresolved'});
    expect(result?.unresolvedText).toBe('Read it.');
    expect(result?.sentences[0].text).toBe('Read it.');
    http.verify();
  });

  it('polls the same passage and keeps separated components and Unicode offsets', fakeAsync(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    const http = TestBed.inject(HttpTestingController);
    let result: DiscoverBreakdown | undefined;
    TestBed.inject(DiscoverBreakdownService).breakdown('🙂 Turn it down.', LanguageCode.EN, true).subscribe(value => result = value);
    const url = `${AppConstants.API_URL}/discover/resolve/EN`;
    const first = http.expectOne(url);
    expect(first.request.body).toEqual({text: '🙂 Turn it down.'});
    first.flush({status: 'pending'}, {status: 202, statusText: 'Accepted'});
    tick(2000);
    const phrase = {headword: 'turn down', status: 'matched', senseId: 'chosen', parts: [[2,6],[10,14]]};
    http.expectOne(url).flush({status: 'completed', sentences: [{text: '🙂 Turn it down.', units: [phrase]}]});
    const parts = result?.sentences[0].parts ?? [];
    expect(parts.map(p => p.text).join('')).toBe('🙂 Turn it down.');
    expect(result?.sentences[0].rows).toEqual([{text: 'Turn … down', unit: parts.find(p => p.unit)!.unit!}]);
    expect(parts.filter(p => p.unit).map(p => p.unit?.senseId)).toEqual(['chosen','chosen']);
    http.verify();
  }));
});
