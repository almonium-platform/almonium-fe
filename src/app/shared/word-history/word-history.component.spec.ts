import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {AppConstants} from '../../app.constants';
import {EncountersService} from './encounters.service';
import {WordHistoryComponent} from './word-history.component';

it('loads private history on demand, pages it and resets it on a word change', () => {
  TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
  const http = TestBed.inject(HttpTestingController);
  const fixture = TestBed.createComponent(WordHistoryComponent);
  const element = fixture.nativeElement as HTMLElement;
  fixture.componentRef.setInput('language', 'EN');
  fixture.componentRef.setInput('entry', 'real');
  fixture.detectChanges();
  http.expectNone(() => true);
  element.querySelector('button')!.click();
  const request = http.expectOne(AppConstants.API_URL + '/encounters/EN?entry=real&offset=0');
  expect(request.request.withCredentials).toBeTrue();
  request.flush({events: [{id: '1', kind: 'INSPECTED', source: 'READER', bookTitle: 'Moon', chapter: 3}], more: true});
  fixture.detectChanges();
  expect(element.textContent).toContain('Moon');
  element.querySelectorAll('button')[1].click();
  http.expectOne(AppConstants.API_URL + '/encounters/EN?entry=real&offset=1')
    .flush({events: [{id: '2', kind: 'REVIEWED', source: 'REVIEW', outcome: 'RECOVERED_WITH_HINT'}], more: false});
  fixture.detectChanges();
  expect(element.textContent).toContain('Recalled with a hint');
  fixture.componentRef.setInput('entry', 'different');
  fixture.detectChanges();
  expect(element.textContent).not.toContain('Moon');
  http.expectOne(AppConstants.API_URL + '/encounters/EN?entry=different&offset=0').flush({events: [], more: false});
  http.verify();
});

it('batches saved words in one reading visit', () => {
  TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
  const http = TestBed.inject(HttpTestingController);
  TestBed.inject(EncountersService).record({language: 'EN', source: 'READER', kind: 'DISPLAYED', visit: 'visit',
    entries: Array.from({length: 51}, (_, index) => String(index))});
  const requests = http.match(AppConstants.API_URL + '/encounters');
  expect(requests.map(request => (request.request.body as {entries: string[]}).entries.length)).toEqual([50, 1]);
  for (const request of requests) {
    expect(request.request.withCredentials).toBeTrue();
    expect((request.request.body as {visit: string}).visit).toBe('visit');
    request.flush(null);
  }
  http.verify();
});
