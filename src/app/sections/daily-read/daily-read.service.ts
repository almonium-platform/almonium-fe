import {HttpClient} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';

export interface Issue {
  id: string;
  day: string;
  bookmarked: boolean;
  passage: {title: string; level: string; interest?: string; queueRequested: boolean; paragraphs: string[]; words: string[]};
}
export interface Shelf {
  day: string;
  level: string;
  interests: string[];
  candidates: number;
  today?: Issue;
}
export type Summary = Pick<Issue, 'id' | 'day' | 'bookmarked'> & {title: string};

@Injectable({providedIn: 'root'})
export class DailyReadService {
  private readonly http = inject(HttpClient);
  private readonly base = AppConstants.API_URL + '/daily-reads/';
  private readonly options = {withCredentials: true};

  shelf(language: LanguageCode) {
    return this.http.get<Shelf>(this.base + language, {...this.options, params: {offset: -new Date().getTimezoneOffset()}});
  }

  create(language: LanguageCode, queue: boolean) {
    return this.http.post<Issue>(this.base + language, null, {...this.options, params: {offset: -new Date().getTimezoneOffset(), queue}});
  }

  history(language: LanguageCode, saved: boolean, before?: string) {
    return this.http.get<{items: Summary[]; more: boolean}>(this.base + language + '/history',
      {...this.options, params: before ? {saved, before} : {saved}});
  }

  open(language: LanguageCode, id: string) {
    return this.http.get<Issue>(this.base + language + '/' + id, this.options);
  }

  bookmark(language: LanguageCode, id: string, saved: boolean) {
    return this.http.put<void>(this.base + language + '/' + id + '/bookmark', null, {...this.options, params: {saved}});
  }
}
