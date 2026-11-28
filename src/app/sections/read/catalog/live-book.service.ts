import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable, timer} from 'rxjs';
import {map, switchMap, takeWhile} from 'rxjs/operators';
import {AppConstants} from '../../../app.constants';
import {LocalStorageService} from '../../../services/local-storage.service';
import {LiveBook, parseLiveBook} from './live-book.model';

const STORAGE_KEY = 'live_books';
/** A wait older than this is not picked up again: the server stops counting a book as arriving after a while. */
const KEPT_MS = 20 * 60 * 1000;
export const LIVE_POLL_MS = 1000;

/**
 * Reading a book that is not on the shelf, now (W18): the tap starts or joins the fetch, and the wait is asked
 * about once a second until the server ends it. The wait's id is kept per work on this device, so a reader who
 * comes back mid-wait sees the current step without tapping again.
 */
@Injectable({providedIn: 'root'})
export class LiveBookService {
  private readonly http = inject(HttpClient);
  private readonly storage = inject(LocalStorageService);

  /** Starts the fetch, or joins one already under way; a refusal is an error with the server's sentence. */
  open(catalogWorkId: string, sourceDownloadUrl: string | null = null): Observable<LiveBook> {
    const body = sourceDownloadUrl ? {catalogWorkId, sourceDownloadUrl} : {catalogWorkId};
    return this.http.post<unknown>(`${AppConstants.BOOKS_URL}/live`, body, {withCredentials: true}).pipe(
      map(parseLiveBook),
      map(book => this.remember(book)),
    );
  }

  /**
   * Where a wait stands, once a second for as long as the book is arriving; the last answer is the ending. The
   * page never gives up on its own: only the server ends the wait.
   */
  watch(preparationId: string): Observable<LiveBook> {
    return timer(0, LIVE_POLL_MS).pipe(
      switchMap(() => this.http.get<unknown>(`${AppConstants.BOOKS_URL}/live/${preparationId}`, {withCredentials: true})),
      map(parseLiveBook),
      map(book => this.remember(book)),
      takeWhile(book => book.state === 'ARRIVING', true),
    );
  }

  /** The wait this device started for a work and has not seen end, if it is recent enough to still be running. */
  standing(catalogWorkId: string): string | null {
    const kept = this.kept()[catalogWorkId];
    return kept && Date.now() - kept.at < KEPT_MS ? kept.id : null;
  }

  private remember(book: LiveBook): LiveBook {
    const kept = this.kept();
    if (book.state === 'ARRIVING' && book.preparationId) kept[book.catalogWorkId] = {id: book.preparationId, at: Date.now()};
    else delete kept[book.catalogWorkId];
    this.storage.saveItem(STORAGE_KEY, kept);
    return book;
  }

  private kept(): Record<string, {id: string; at: number}> {
    return this.storage.getItem<Record<string, {id: string; at: number}>>(STORAGE_KEY) ?? {};
  }
}
