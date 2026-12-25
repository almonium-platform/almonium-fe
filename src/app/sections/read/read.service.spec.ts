import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {AppConstants} from '../../app.constants';
import {ReadService} from './read.service';

describe('ReadService', () => {
  const importId = '01989f47-4c2a-7a10-9e5b-751983624a99';
  const upload = `${AppConstants.BOOK_IMPORTS_URL}/${importId}`;
  let service: ReadService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({providers: [provideHttpClient(), provideHttpClientTesting()]});
    service = TestBed.inject(ReadService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('asks for both kinds of book the same way, and signs only the request for an upload', () => {
    service.getChapters({slug: 'emma'}).subscribe();
    expect(http.expectOne(`${AppConstants.PUBLIC_BOOKS_URL}/emma/chapters`).request.withCredentials).toBeFalse();
    service.getChapters({importId}).subscribe();
    expect(http.expectOne(`${upload}/chapters`).request.withCredentials).toBeTrue();
    service.loadText({importId}).subscribe();
    expect(http.expectOne(`${upload}/text`).request.withCredentials).toBeTrue();
  });

  it('asks again for words that were not counted yet, and once for words that were', () => {
    const words = {chapterId: importId, chapterSequence: 0, language: 'en', words: []};
    const url = `${upload}/chapters/0/vocabulary`;
    service.getChapterVocabulary({importId}, 0).subscribe();
    http.expectOne(url).flush({...words, status: 'pending'});
    service.getChapterVocabulary({importId}, 0).subscribe();
    http.expectOne(url).flush({...words, status: 'ready'});
    service.getChapterVocabulary({importId}, 0).subscribe();
  });

  it('keeps the place of an upload under the upload, and of a library book with its chapter', () => {
    service.saveProgress({importId}, 40.4, {chapter: 3}).subscribe();
    http.expectOne(`${upload}/progress?percentage=40`);
    service.saveProgress({bookId: 'b'}, 40, {chapter: 3}).subscribe();
    http.expectOne(`${AppConstants.BOOKS_URL}/b/progress?percentage=40&chapter=3`);
  });

  it('sends the security token with the save made while the page closes, or the server refuses it', () => {
    document.cookie = 'XSRF-TOKEN=a%2Bb; path=/';
    const beacon = spyOn(navigator, 'sendBeacon').and.returnValue(true);
    expect(service.sendProgressBeacon({importId}, 40)).toBeTrue();
    const [url, body] = beacon.calls.mostRecent().args;
    expect(url).toBe(`${upload}/progress?percentage=40`);
    expect((body as URLSearchParams).get('_csrf')).toBe('a+b');
    document.cookie = 'XSRF-TOKEN=; path=/; max-age=0';
  });
});
