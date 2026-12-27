import {Injectable, inject} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {Observable} from 'rxjs';
import {AppConstants} from '../app.constants';

export type CoverStatus = 'APPROVED' | 'NONE' | 'REJECTED';

/** One work's cover as it was decided: what was chosen, from where, on what licence, and why. */
export interface CoverRow {
  workSlug: string;
  status: CoverStatus;
  imageVersion: string | null;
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

  /** The works not looked at yet: what the next run of the plan script takes. */
  pending(): Observable<string[]> {
    return this.http.get<string[]>(`${AppConstants.OPS_URL}/covers/pending`, {withCredentials: true});
  }

  /** Puts one work back among the pending, so the next run looks at it again. */
  retry(workSlug: string): Observable<void> {
    return this.http.post<void>(`${AppConstants.OPS_URL}/covers/${encodeURIComponent(workSlug)}/retry`, {}, {withCredentials: true});
  }

  reject(workSlug: string): Observable<void> {
    return this.http.post<void>(`${AppConstants.OPS_URL}/covers/${encodeURIComponent(workSlug)}/reject`, {}, {withCredentials: true});
  }
}
