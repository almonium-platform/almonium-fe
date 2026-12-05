import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {provideHttpClient} from '@angular/common/http';
import {TestBed, fakeAsync, tick} from '@angular/core/testing';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';
import {DiscoverBreakdown, DiscoverBreakdownService} from './discover-breakdown.service';

describe('DiscoverBreakdownService', () => {
  it('polls the same passage and keeps separated components and Unicode offsets', fakeAsync(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    const http = TestBed.inject(HttpTestingController);
    let result: DiscoverBreakdown | undefined;
    TestBed.inject(DiscoverBreakdownService).breakdown('🙂 Turn it down.', LanguageCode.EN).subscribe(value => result = value);
    const url = `${AppConstants.PUBLIC_URL}/discover/resolve/EN`;
    const first = http.expectOne(url);
    expect(first.request.body).toEqual({text: '🙂 Turn it down.'});
    first.flush({status: 'pending'}, {status: 202, statusText: 'Accepted'});
    tick(2000);
    const phrase = {headword: 'turn down', status: 'matched', senseId: 'chosen', parts: [[2,6],[10,14]]};
    http.expectOne(url).flush({status: 'completed', sentences: [{text: '🙂 Turn it down.', units: [phrase]}]});
    const parts = result?.sentences[0].parts ?? [];
    expect(parts.map(p => p.text).join('')).toBe('🙂 Turn it down.');
    expect(parts.filter(p => p.unit).map(p => p.unit?.senseId)).toEqual(['chosen','chosen']);
    http.verify();
  }));
});
