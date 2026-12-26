import {provideHttpClient} from '@angular/common/http';
import {HttpTestingController, provideHttpClientTesting} from '@angular/common/http/testing';
import {TestBed} from '@angular/core/testing';
import {AppConstants} from '../../app.constants';
import {UserInfoService} from '../../services/user-info.service';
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

  describe('a shelf seen before', () => {
    const book = (title: string) => ({
      id: '01989f47-4c2a-7a10-9e5b-751983624a25', editionSlug: 'emma-en-original', workSlug: 'emma', title, author: 'Jane Austen',
      description: null, hook: null, publicationYear: 1815, coverUrl: null, wordCount: 160000, language: 'EN', cefrLevel: 'C1',
      editionType: 'original', progressPercentage: null, currentChapter: null, chapterCount: 55, place: null,
      hasTranslation: false, hasParallelTranslation: false, isTranslation: false, levelProvisional: false, otherTitles: [],
    });
    const titles = (seen: {title: string}[][]) => seen.map(shelf => shelf.map(item => item.title));

    it('is given at once on the next visit, and the server\'s answer after it', () => {
      service.getBooks().subscribe();
      http.expectOne(AppConstants.PUBLIC_BOOKS_URL).flush([book('Emma')]);

      const seen: {title: string}[][] = [];
      service.getBooks().subscribe(shelf => seen.push(shelf));
      expect(titles(seen)).toEqual([['Emma']]);
      http.expectOne(AppConstants.PUBLIC_BOOKS_URL).flush([book('Emma'), book('Persuasion')]);
      expect(titles(seen)).toEqual([['Emma'], ['Emma', 'Persuasion']]);
    });

    it('stays when the server cannot be reached, where a first visit is told of the failure', () => {
      let failed = false;
      service.getBooks().subscribe({error: () => failed = true});
      http.expectOne(AppConstants.PUBLIC_BOOKS_URL).flush(null, {status: 503, statusText: 'Unavailable'});
      expect(failed).toBeTrue();

      service.getBooks().subscribe();
      http.expectOne(AppConstants.PUBLIC_BOOKS_URL).flush([book('Emma')]);
      const seen: {title: string}[][] = [];
      failed = false;
      service.getBooks().subscribe({next: shelf => seen.push(shelf), error: () => failed = true});
      http.expectOne(AppConstants.PUBLIC_BOOKS_URL).flush(null, {status: 503, statusText: 'Unavailable'});
      expect(titles(seen)).toEqual([['Emma']]);
      expect(failed).toBeFalse();
    });

    it('is a member\'s own, kept per language and let go when they sign out', () => {
      const url = `${AppConstants.BOOKS_URL}/language/EN?includeTranslations=true`;
      const shelf = {continueReading: [], available: [book('Emma')], favorites: []};
      service.getBooksForLang('EN', true).subscribe();
      http.expectOne(url).flush(shelf);

      let emissions = 0;
      service.getBooksForLang('EN', true).subscribe(() => emissions++);
      expect(emissions).toBe(1);
      http.expectOne(url).flush(shelf);
      expect(emissions).toBe(2);

      TestBed.inject(UserInfoService).clearUserInfo();
      emissions = 0;
      service.getBooksForLang('EN', true).subscribe(() => emissions++);
      expect(emissions).toBe(0);
      http.expectOne(url).flush(shelf);
    });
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
