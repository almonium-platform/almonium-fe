import {HttpClient} from '@angular/common/http';
import {Injectable, inject} from '@angular/core';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';
import {Deck, DeckCount, DeckPage, Library, Rules} from './decks';

@Injectable({providedIn: 'root'})
export class DecksService {
  private readonly http = inject(HttpClient);
  private readonly options = {withCredentials: true};
  private readonly base = AppConstants.API_URL + '/study-decks/';

  library(language: LanguageCode) {
    return this.http.get<Library>(this.base + language, this.options);
  }

  count(language: LanguageCode, rules: Rules) {
    return this.http.post<DeckCount>(this.base + language + '/count', {rules}, this.options);
  }

  search(language: LanguageCode, fluent: LanguageCode, rules: Rules, offset: number) {
    return this.http.post<DeckPage>(this.base + language + '/search', {rules, fluent, offset}, this.options);
  }

  save(language: LanguageCode, {id, title, rules}: Deck) {
    return id
      ? this.http.put<Deck>(this.base + language + '/' + id, {title, rules}, this.options)
      : this.http.post<Deck>(this.base + language, {title, rules}, this.options);
  }

  remove(language: LanguageCode, id: string) {
    return this.http.delete<void>(this.base + language + '/' + id, this.options);
  }
}
