import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable} from 'rxjs';
import {AppConstants} from '../app.constants';

export type CoverStatus = 'APPROVED' | 'NONE' | 'REJECTED';

/** One work's cover as it was decided: what was chosen, from where, on what licence, and why. */
export interface CoverRow {
  workSlug: string;
  status: CoverStatus;
  sourcePageUrl: string | null;
  artist: string | null;
  licence: string | null;
  licenceBasis: string | null;
  reason: string | null;
  model: string | null;
  checkedAt: string;
}

/** /ops → Covers: the art chosen for each work, a way to take one down and a way to look again. */
@Injectable({providedIn: 'root'})
export class OpsCoversService {
  private http = inject(HttpClient);

  covers(): Observable<CoverRow[]> {
    return this.http.get<CoverRow[]>(`${AppConstants.OPS_URL}/covers`, {withCredentials: true});
  }

  /** Looks for art for every work that was never looked at; the server works through them in the background. */
  run(): Observable<void> {
    return this.http.post<void>(`${AppConstants.OPS_URL}/covers/run`, {}, {withCredentials: true});
  }

  retry(workSlug: string): Observable<{status: CoverStatus}> {
    return this.http.post<{status: CoverStatus}>(`${AppConstants.OPS_URL}/covers/${encodeURIComponent(workSlug)}/retry`, {}, {withCredentials: true});
  }

  reject(workSlug: string): Observable<void> {
    return this.http.post<void>(`${AppConstants.OPS_URL}/covers/${encodeURIComponent(workSlug)}/reject`, {}, {withCredentials: true});
  }
}
