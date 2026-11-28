import {HttpClient} from '@angular/common/http';
import {Injectable, inject} from '@angular/core';
import {Observable, map} from 'rxjs';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';
import {expectArray, expectNullableNumber, expectNullableString, expectNumber, expectRecord, expectString} from '../../shared/runtime-validation';
import {HigherLowerWord} from './higher-lower-rules';

export interface HigherLowerRunResult {
  best: number;
  previousBest: number | null;
}

/** Higher or Lower's three calls: a fresh batch of words (public), and the signed-in member's best runs. */
@Injectable({providedIn: 'root'})
export class HigherLowerService {
  private readonly http = inject(HttpClient);

  words(language: LanguageCode, fluent: LanguageCode | null): Observable<HigherLowerWord[]> {
    const params: Record<string, string> = fluent ? {fluent} : {};
    return this.http.get<unknown>(`${AppConstants.PUBLIC_URL}/play/higher-lower/${language}/words`, {params, withCredentials: true})
      .pipe(map(body => expectArray(body, 'words').map((item, index) => {
        const row = expectRecord(item, `words[${index}]`);
        return {
          headword: expectString(row['headword'], `words[${index}].headword`),
          gloss: expectNullableString(row['gloss'], `words[${index}].gloss`),
          perMillion: expectNumber(row['perMillion'], `words[${index}].perMillion`),
          rank: expectNumber(row['rank'], `words[${index}].rank`),
        };
      })));
  }

  /** The best run per language, keyed by language code. */
  bests(): Observable<Partial<Record<LanguageCode, number>>> {
    return this.http.get<unknown>(`${AppConstants.API_URL}/play/higher-lower/bests`, {withCredentials: true}).pipe(map(body => {
      const bests: Partial<Record<LanguageCode, number>> = {};
      expectArray(body, 'bests').forEach((item, index) => {
        const row = expectRecord(item, `bests[${index}]`);
        bests[expectString(row['language'], `bests[${index}].language`) as LanguageCode] =
          expectNumber(row['best'], `bests[${index}].best`);
      });
      return bests;
    }));
  }

  record(language: LanguageCode, length: number): Observable<HigherLowerRunResult> {
    return this.http.put<unknown>(`${AppConstants.API_URL}/play/higher-lower/bests/${language}`, {length}, {withCredentials: true})
      .pipe(map(body => {
        const row = expectRecord(body, 'run');
        return {
          best: expectNumber(row['best'], 'run.best'),
          previousBest: expectNullableNumber(row['previousBest'], 'run.previousBest'),
        };
      }));
  }
}
