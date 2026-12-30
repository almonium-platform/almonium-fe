import {provideHttpClient, withXhr} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {AppConstants} from '../app.constants';
import {OpsService} from './ops.service';

describe('OpsService', () => {
  let service: OpsService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(withXhr()), provideHttpClientTesting()]});
    service = TestBed.inject(OpsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads Google usage with the selected spend window and credentials', () => {
    const googleTranslations = {requests: 2, inputCharacters: 20, outputCharacters: 25, listUsd: 0.00045,
      lines: [{product: 'reader' as const, model: 'translation-llm', requests: 2, inputCharacters: 20, outputCharacters: 25, listUsd: 0.00045}]};
    service.spendReport(7).subscribe(report => expect(report.googleTranslations).toEqual(googleTranslations));
    const request = http.expectOne(`${AppConstants.OPS_URL}/spend?days=7`);
    expect(request.request.withCredentials).toBeTrue();
    request.flush({googleTranslations});
  });

  it('seeds English reviews on the chosen account with the session cookie', () => {
    const result = {added: 63, skipped: 1, reviews: 159};
    service.seedEnglishReviews('u1').subscribe(value => expect(value).toEqual(result));
    const request = http.expectOne(`${AppConstants.OPS_URL}/users/u1/review/seed-english`);
    expect(request.request.method).toBe('POST');
    expect(request.request.withCredentials).toBeTrue();
    request.flush(result);
  });

  it('deletes a user account with the session cookie', () => {
    service.deleteUser('u1').subscribe();
    const request = http.expectOne(`${AppConstants.OPS_URL}/users/u1`);
    expect(request.request.method).toBe('DELETE');
    expect(request.request.withCredentials).toBeTrue();
    request.flush({});
  });
});
