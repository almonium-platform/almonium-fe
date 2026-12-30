import {logger} from "../../shared/logger";
import { Injectable, inject } from "@angular/core";
import {HttpClient, HttpParams, HttpResponse} from "@angular/common/http";
import {AppConstants} from "../../app.constants";
import {
  Book,
  BookMiniDetails,
  BookshelfView,
  parseBook,
  parseBookMiniDetails,
  parseBooks,
  parseBookshelfView,
  ReadingPlace,
} from "./book.model";
import {
  BookImport,
  BookImportMetadataUpdate,
  BookImportQuota,
  LibrarySuggestion,
  parseBookImport,
  parseBookImportQuota,
  parseBookImports,
  parseLibrarySuggestion,
} from './book-import.model';
import {
  TranslationOrder,
  TranslationRequestQuota,
  parseTranslationOrders,
  parseTranslationRequestQuota,
} from './translation-order.model';
import {concat, EMPTY, Observable, of} from "rxjs";
import {expectBoolean, expectRecord, expectString} from '../../shared/runtime-validation';
import {parseSessionUrlResponse} from '../../models/plan.model';
import {BookChapter, parseBookChapters} from './book-chapter.model';
import {BookSource, bookSourceUrl, ProgressTarget, progressUrl} from './book-source';
import {xsrfToken} from '../../authentication/auth/xsrf-interceptor';
import {UserInfoService} from '../../services/user-info.service';
import {ChapterVocabulary, parseChapterVocabulary} from './chapter-vocabulary.model';
import {BookCertificate, parseBookCertificate} from './certificate/certificate.model';
import {catchError, map, shareReplay, tap} from 'rxjs/operators';

export type ShelfAction = 'ADD' | 'REMOVE' | 'FINISH' | 'REREAD' | 'FORGET' | 'QUALIFY';

@Injectable({
  providedIn: 'root',
})
export class ReadService {
  private http = inject(HttpClient);
  /** The chapter-end list and the rail ask for the same chapter; one request serves both. */
  private readonly vocabularyCache = new Map<string, Observable<ChapterVocabulary>>();
  private publicShelf: Book[] | null = null;
  private readonly memberShelves = new Map<string, BookshelfView>();

  constructor() {
    // A kept shelf carries its reader's progress: whoever signs out takes theirs along.
    inject(UserInfoService).userInfo$.subscribe(user => {
      if (!user) this.memberShelves.clear();
    });
  }


  /**
   * The public shelf. The first visit waits for the server; every later one is given the shelf of the visit
   * before at once and the server's answer after it, so coming back from a book never shows an empty page.
   * The browser keeps the answer too and the server says "unchanged" in a few bytes, so the second emission is
   * cheap. An answer that fails after the kept shelf was shown is dropped: the kept shelf stays.
   */
  getBooks(): Observable<Book[]> {
    const fresh = this.http.get<unknown>(AppConstants.PUBLIC_BOOKS_URL, {withCredentials: true}).pipe(
      map(parseBooks),
      tap(books => this.publicShelf = books),
    );
    const kept = this.publicShelf;
    return kept ? concat(of(kept), fresh.pipe(catchError(() => EMPTY))) : fresh;
  }

  getPublicBook(editionSlug: string): Observable<Book> {
    return this.http.get<unknown>(`${AppConstants.PUBLIC_BOOKS_URL}/${editionSlug}`)
      .pipe(map(value => parseBook(value)));
  }

  getPublicPassage(slug: string, chapter: number, text: string): Observable<{book: Book; chapter: string; text: string}> {
    const url = `${AppConstants.PUBLIC_BOOKS_URL}/${slug}/chapters/${chapter}/passage`;
    return this.http.get<unknown>(url, {params: {text}}).pipe(map(value => {
      const passage = expectRecord(value, 'passage');
      return {
        book: parseBook(passage['book']), chapter: expectString(passage['chapter'], 'passage.chapter'),
        text: expectString(passage['text'], 'passage.text'),
      };
    }));
  }

  getChapters(source: BookSource): Observable<BookChapter[]> {
    return this.http.get<unknown>(`${bookSourceUrl(source)}/chapters`, this.credentials(source))
      .pipe(map(parseBookChapters));
  }

  getChapterVocabulary(source: BookSource, sequence: number): Observable<ChapterVocabulary> {
    const url = `${bookSourceUrl(source)}/chapters/${sequence}/vocabulary`;
    let cached = this.vocabularyCache.get(url);
    if (!cached) {
      cached = this.http.get<unknown>(url, this.credentials(source))
        .pipe(
          map(parseChapterVocabulary),
          tap({
            // Words not counted yet will be: the next chapter opened asks again.
            next: vocabulary => { if (vocabulary.status === 'pending' || vocabulary.status === 'stale') this.vocabularyCache.delete(url); },
            error: () => this.vocabularyCache.delete(url),
          }),
          shareReplay(1),
        );
      this.vocabularyCache.set(url, cached);
    }
    return cached;
  }

  loadText(source: BookSource): Observable<HttpResponse<ArrayBuffer>> {
    return this.http.get(`${bookSourceUrl(source)}/text`, {
      ...this.credentials(source),
      responseType: 'arraybuffer',
      observe: 'response',
    });
  }

  /** The library is open to everyone; an upload is served to its owner alone. */
  private credentials(source: BookSource): {withCredentials: boolean} {
    return {withCredentials: 'importId' in source};
  }

  getPublicParallelText(editionSlug: string, companionSlug: string): Observable<HttpResponse<ArrayBuffer>> {
    return this.http.get(`${AppConstants.PUBLIC_BOOKS_URL}/${editionSlug}/parallel-edition/${companionSlug}`, {
      responseType: 'arraybuffer',
      observe: 'response',
    });
  }

  createBookImport(form: FormData): Observable<BookImport> {
    return this.http.post<unknown>(AppConstants.BOOK_IMPORTS_URL, form, {withCredentials: true})
      .pipe(map(parseBookImport));
  }

  getBookImport(id: string): Observable<BookImport> {
    return this.http.get<unknown>(`${AppConstants.BOOK_IMPORTS_URL}/${id}`, {withCredentials: true})
      .pipe(map(parseBookImport));
  }

  updateBookImportMetadata(id: string, metadata: BookImportMetadataUpdate): Observable<BookImport> {
    return this.http.put<unknown>(`${AppConstants.BOOK_IMPORTS_URL}/${id}/metadata`, metadata, {withCredentials: true})
      .pipe(map(parseBookImport));
  }

  getBookImports(): Observable<BookImport[]> {
    return this.http.get<unknown>(AppConstants.BOOK_IMPORTS_URL, {withCredentials: true})
      .pipe(map(parseBookImports));
  }

  getBookImportQuota(): Observable<BookImportQuota> {
    return this.http.get<unknown>(`${AppConstants.BOOK_IMPORTS_URL}/quota`, {withCredentials: true})
      .pipe(map(parseBookImportQuota));
  }

  /** Replaces the file behind an import; the details stay, the allowance is not spent again. */
  replaceBookImportFile(id: string, form: FormData): Observable<BookImport> {
    return this.http.put<unknown>(`${AppConstants.BOOK_IMPORTS_URL}/${id}/file`, form, {withCredentials: true})
      .pipe(map(parseBookImport));
  }

  deleteBookImport(id: string): Observable<void> {
    return this.http.delete<void>(`${AppConstants.BOOK_IMPORTS_URL}/${id}`, {withCredentials: true});
  }

  suggestForLibrary(id: string): Observable<LibrarySuggestion> {
    return this.http.post<unknown>(`${AppConstants.BOOK_IMPORTS_URL}/${id}/suggestion`, {}, {withCredentials: true})
      .pipe(map(value => parseLibrarySuggestion(value, 'librarySuggestion')));
  }

  withdrawLibrarySuggestion(id: string): Observable<void> {
    return this.http.delete<void>(`${AppConstants.BOOK_IMPORTS_URL}/${id}/suggestion`, {withCredentials: true});
  }

  /** A member's shelf in one language: the one of the visit before at once, like the public shelf, then the server's. */
  getBooksForLang(language: string, includeTranslations: boolean): Observable<BookshelfView> {
    const url = `${AppConstants.BOOKS_URL}/language/${language}`;
    const params = new HttpParams().set('includeTranslations', includeTranslations.toString());
    const key = `${language}|${includeTranslations}`;
    const fresh = this.http.get<unknown>(url, {params, withCredentials: true}).pipe(
      map(parseBookshelfView),
      tap(shelf => this.memberShelves.set(key, shelf)),
    );
    const kept = this.memberShelves.get(key);
    return kept ? concat(of(kept), fresh.pipe(catchError(() => EMPTY))) : fresh;
  }


  getParallelText(id1: string, language: string): Observable<HttpResponse<ArrayBuffer>> {
    const url = `${AppConstants.BOOKS_URL}/${id1}/parallel/${language}`;
    return this.http.get(url, {
      withCredentials: true,
      responseType: 'arraybuffer',
      observe: 'response'
    });
  }

  getBookById(bookId: string, language: string): Observable<Book> {
    const url = `${AppConstants.BOOKS_URL}/${bookId}/language/${language}`;
    return this.http.get<unknown>(url, {withCredentials: true}).pipe(map(value => parseBook(value)));
  }

  getMiniBookDetailsById(bookId: string): Observable<BookMiniDetails> {
    const url = `${AppConstants.BOOKS_URL}/${bookId}`;
    return this.http.get<unknown>(url, {withCredentials: true}).pipe(map(parseBookMiniDetails));
  }

  /** Every translation the caller has asked for, across all books. */
  getTranslationOrders(): Observable<TranslationOrder[]> {
    const url = `${AppConstants.BOOKS_URL}/orders`;
    return this.http.get<unknown>(url, {withCredentials: true}).pipe(map(parseTranslationOrders));
  }

  getTranslationRequestQuota(): Observable<TranslationRequestQuota> {
    const url = `${AppConstants.BOOKS_URL}/orders/quota`;
    return this.http.get<unknown>(url, {withCredentials: true}).pipe(map(parseTranslationRequestQuota));
  }

  /** The fulfilment notice is shown until the reader opens it once. */
  markTranslationOrderSeen(orderId: string): Observable<void> {
    const url = `${AppConstants.BOOKS_URL}/orders/${orderId}/seen`;
    return this.http.post<void>(url, {}, {withCredentials: true});
  }

  orderTranslation(bookId: string, language: string): Observable<unknown> {
    const url = `${AppConstants.BOOKS_URL}/${bookId}/language/${language}/orders`;
    return this.http.post(url, {}, {withCredentials: true});
  }

  /**
   * What paying for a missing edition means for this reader: whether they may pay here at all (staging sells to
   * its operators alone), and whether the payment would bring a month of Premium, which only the first one does.
   */
  getEditionOffer(): Observable<{sold: boolean; premiumGift: boolean}> {
    const url = `${AppConstants.BOOKS_URL}/purchases/offer`;
    return this.http.get<unknown>(url, {withCredentials: true}).pipe(map(value => {
      const offer = expectRecord(value, 'editionOffer');
      return {sold: offer['sold'] === true, premiumGift: offer['premiumGift'] === true};
    }));
  }

  /** Opens the single payment that has this book made in this language; the answer is the checkout page. */
  purchaseEdition(bookId: string, language: string): Observable<string> {
    const url = `${AppConstants.BOOKS_URL}/${bookId}/language/${language}/purchase`;
    return this.http.post<unknown>(url, {}, {withCredentials: true})
      .pipe(map(value => parseSessionUrlResponse(value).sessionUrl));
  }

  cancelTranslationOrder(bookId: string, language: string): Observable<unknown> {
    const url = `${AppConstants.BOOKS_URL}/${bookId}/language/${language}/orders`;
    return this.http.delete(url, {withCredentials: true});
  }

  favoriteBook(bookId: string, language: string): Observable<unknown> {
    const url = `${AppConstants.BOOKS_URL}/${bookId}/language/${language}/favorite`;
    return this.http.post(url, {}, {withCredentials: true}).pipe(tap(() => this.memberShelves.clear()));
  }

  unfavoriteBook(bookId: string, language: string): Observable<unknown> {
    const url = `${AppConstants.BOOKS_URL}/${bookId}/language/${language}/favorite`;
    return this.http.delete(url, {withCredentials: true}).pipe(tap(() => this.memberShelves.clear()));
  }

  loadBook(bookId: string): Observable<HttpResponse<ArrayBuffer>> {
    const url = `${AppConstants.BOOKS_URL}/${bookId}/text`;
    return this.http.get(url, {
      withCredentials: true,
      responseType: 'arraybuffer',
      observe: 'response'
    });
  }

  // --- The certificate (K) ---

  /** Reaching the end of the last chapter: the certificate is issued, or the one already issued comes back. */
  issueCertificate(bookId: string): Observable<BookCertificate> {
    return this.http.post<unknown>(`${AppConstants.BOOKS_URL}/${bookId}/certificate`, {}, {withCredentials: true})
      .pipe(map(parseBookCertificate));
  }

  setCertificateVisibility(bookId: string, publicPage: boolean): Observable<BookCertificate> {
    return this.http.put<unknown>(`${AppConstants.BOOKS_URL}/${bookId}/certificate/visibility`, {publicPage}, {withCredentials: true})
      .pipe(map(parseBookCertificate));
  }

  /** "Save as image": the 1200×630 PNG the link unfurls into, for the owner whether or not the page is on. */
  getCertificateImage(bookId: string): Observable<Blob> {
    return this.http.get(`${AppConstants.BOOKS_URL}/${bookId}/certificate/image`, {withCredentials: true, responseType: 'blob'});
  }

  /** The public page's record; a page that is off is a 404, which the page shows as the missing-page state. */
  getPublicCertificate(username: string, editionSlug: string): Observable<BookCertificate> {
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/certificates/${encodeURIComponent(username)}/${encodeURIComponent(editionSlug)}`)
      .pipe(map(parseBookCertificate));
  }

  // --- The rest of a book whose first chapter is here ---

  /** Whether this reader has asked for the rest. */
  restAsked(bookId: string): Observable<boolean> {
    return this.http.get<unknown>(`${AppConstants.BOOKS_URL}/${bookId}/rest`, {withCredentials: true}).pipe(map(parseRestAsked));
  }

  askForRest(bookId: string): Observable<boolean> {
    return this.http.put<unknown>(`${AppConstants.BOOKS_URL}/${bookId}/rest`, {}, {withCredentials: true}).pipe(map(parseRestAsked));
  }

  takeBackRest(bookId: string): Observable<boolean> {
    return this.http.delete<unknown>(`${AppConstants.BOOKS_URL}/${bookId}/rest`, {withCredentials: true}).pipe(map(parseRestAsked));
  }

  openReader(bookId: string): Observable<number> {
    return this.http.post<number>(`${AppConstants.BOOKS_URL}/${bookId}/opened`, null, {withCredentials: true});
  }

  changeShelf(bookId: string, action: ShelfAction): Observable<void> {
    return this.http.post<void>(`${AppConstants.BOOKS_URL}/${bookId}/shelf`, null, {params: {action}, withCredentials: true})
      .pipe(tap(() => this.memberShelves.clear()));
  }

  clearRecent(language: string): Observable<void> {
    return this.http.delete<void>(`${AppConstants.BOOKS_URL}/language/${language}/recent`, {withCredentials: true})
      .pipe(tap(() => this.memberShelves.clear()));
  }

  // --- Progress Methods ---
  deleteProgress(bookId: string): Observable<void> { // Return void for clarity
    const url = `${AppConstants.BOOKS_URL}/${bookId}/progress`;
    return this.http.delete<void>(url, {withCredentials: true}).pipe(
      tap(() => logger.debug(`ReadService: Deleted progress for ${bookId}`)),
    );
  }

  /**
   * Saves progress using a standard HTTP POST request with query parameters.
   * Use for regular saves and ngOnDestroy.
   */
  saveProgress(target: ProgressTarget, percentage: number, place: ReadingPlace | null = null): Observable<void> {
    const url = progressUrl(target);
    percentage = Math.max(0, Math.min(percentage < 100 ? 99 : 100, Math.round(percentage)));
    let params = new HttpParams().set('percentage', percentage.toString());
    if (place && 'bookId' in target) params = params.set('chapter', String(place.chapter));

    return this.http.post<void>(url, null, {params, withCredentials: true}).pipe(
      tap(() => logger.debug(`ReadService: Saved progress ${percentage}% at ${url}`)),
    );
  }

  /**
   * Saves progress using the Beacon API.
   * Use for 'beforeunload' event. Returns true if beacon was queued, false otherwise.
   */
  sendProgressBeacon(target: ProgressTarget, percentage: number, place: ReadingPlace | null = null): boolean {
    if (!navigator.sendBeacon) {
      logger.warn('ReadService: Beacon API not supported.');
      return false;
    }

    percentage = Math.max(0, Math.min(percentage < 100 ? 99 : 100, Math.round(percentage)));
    const placeQuery = place && 'bookId' in target ? `&chapter=${place.chapter}` : '';
    const url = `${progressUrl(target)}?percentage=${percentage}${placeQuery}`;

    try {
      // A beacon cannot carry headers, so the token goes in the form body, the other place the server reads it.
      const sent = navigator.sendBeacon(url, new URLSearchParams({_csrf: xsrfToken() ?? ''}));
      if (sent) {
        logger.debug(`ReadService: Sent Beacon progress ${percentage}% to ${url}`);
      } else {
        logger.warn(`ReadService: Beacon API returned false for ${url}`);
      }
      return sent;
    } catch (e) {
      logger.error(`ReadService: Error sending beacon to ${url}`, e);
      return false;
    }
  }
}

function parseRestAsked(value: unknown): boolean {
  return expectBoolean(expectRecord(value, 'rest')['asked'], 'rest.asked');
}
