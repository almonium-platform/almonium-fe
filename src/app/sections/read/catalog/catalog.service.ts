import {Injectable, inject} from '@angular/core';
import {HttpClient, HttpParams} from '@angular/common/http';
import {Observable} from 'rxjs';
import {map} from 'rxjs/operators';
import {AppConstants} from '../../../app.constants';
import {LanguageCode} from '../../../models/language.enum';
import {CatalogHit, SourceOption, WorkUnlocks, parseCatalogHit, parseCatalogHits, WorkPage, parseWorkPage, parseSourceOptions, parseWorkUnlocks} from './catalog.model';

/** Every notable book, metadata only: what search lands on when the shelf does not have it. */
@Injectable({providedIn: 'root'})
export class CatalogService {
  private http = inject(HttpClient);

  /**
   * Open to guests; the state of each hit depends on the reader's country, which the server reads from the address.
   * With a language, each hit also says how many want it in that language and, for a member (the session cookie
   * goes along), whether they do.
   */
  search(query: string, limit = 20, language: LanguageCode | null = null): Observable<CatalogHit[]> {
    let params = new HttpParams().set('q', query).set('limit', String(limit));
    if (language) params = params.set('language', language);
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/catalog/search`, {params, withCredentials: true})
      .pipe(map(parseCatalogHits));
  }

  /**
   * Public Domain Day: the best-known works that become free on 1 January of `year` (next year by the server's
   * calendar when null), as search hits, so readers and the viewer's own want come along with a language.
   */
  comingFree(year: number | null = null, limit = 12, language: LanguageCode | null = null): Observable<CatalogHit[]> {
    let params = new HttpParams().set('limit', String(limit));
    if (year !== null) params = params.set('year', String(year));
    if (language) params = params.set('language', language);
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/catalog/coming-free`, {params, withCredentials: true})
      .pipe(map(parseCatalogHits));
  }

  /** One work by id, for the page a copyrighted work opens (W15). Open to guests; the visit counts as demand. */
  work(catalogWorkId: string): Observable<CatalogHit> {
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/catalog/works/${catalogWorkId}`, {withCredentials: true})
      .pipe(map(value => parseCatalogHit(value)));
  }

  /**
   * Everything a work's page shows (W15–W17, W19). Open to guests; with a language, the reading language, it also
   * says the work's place in the queue and whether the viewer wants it.
   */
  page(catalogWorkId: string, language: LanguageCode | null = null): Observable<WorkPage> {
    const params = language ? new HttpParams().set('language', language) : new HttpParams();
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/catalog/works/${catalogWorkId}/page`, {params, withCredentials: true})
      .pipe(map(parseWorkPage));
  }

  /** The libraries a work's text can come from, best first, the default a want is made from marked. */
  sources(catalogWorkId: string): Observable<SourceOption[]> {
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/catalog/works/${catalogWorkId}/sources`, {withCredentials: true})
      .pipe(map(parseSourceOptions));
  }

  /** Where and when one work is free to read, country by country: the unlock map (W7). Open to guests. */
  unlocks(catalogWorkId: string): Observable<WorkUnlocks> {
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/catalog/works/${catalogWorkId}/unlocks`, {withCredentials: true})
      .pipe(map(parseWorkUnlocks));
  }
}
