import {HttpClient} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {Subject} from 'rxjs';
import {AppConstants} from '../../app.constants';

export interface WordEvent {
  id: string;
  at: string;
  entry: string;
  source: 'ALMO' | 'DISCOVER' | 'READER' | 'REVIEW' | 'COLLECTION';
  kind: 'DISPLAYED' | 'INSPECTED' | 'TRANSLATED' | 'SAVED' | 'REVIEWED';
  context?: string;
  bookTitle?: string;
  chapter?: number;
  outcome?: string;
  intent?: string;
  confusedWith?: string;
}

type Observation = Pick<WordEvent, 'bookTitle' | 'chapter' | 'context'> & {
  language: string;
  source: 'ALMO' | 'DISCOVER' | 'READER';
  kind: 'DISPLAYED' | 'INSPECTED' | 'TRANSLATED';
  entries: string[];
  visit?: string;
};

@Injectable({providedIn: 'root'})
export class EncountersService {
  private readonly http = inject(HttpClient);
  private readonly url = AppConstants.API_URL + '/encounters';
  readonly changes = new Subject<void>();

  record(observation: Observation): void {
    const entries = observation.entries.filter(entry => entry.trim() && entry.length <= 255);
    for (let i = 0; i < entries.length; i += 50) {
      const body = {...observation, entries: entries.slice(i, i + 50),
        context: observation.context?.slice(0, 2000), bookTitle: observation.bookTitle?.slice(0, 500)};
      // Closing the sheet must not cancel this write. A failed observation never interrupts reading.
      this.http.post<void>(this.url, body, {withCredentials: true}).subscribe({
        next: () => this.changes.next(),
        error: () => undefined,
      });
    }
  }

  history(language: string, entry: string, offset: number) {
    return this.http.get<{events: WordEvent[]; more: boolean}>(this.url + '/' + language,
      {params: entry ? {entry, offset} : {offset}, withCredentials: true});
  }
}
