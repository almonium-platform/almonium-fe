import {HttpClient} from '@angular/common/http';
import {inject, Injectable} from '@angular/core';
import {map, Observable} from 'rxjs';
import {AppConstants} from '../app.constants';
import {LanguageCode} from '../models/language.enum';

@Injectable({providedIn: 'root'})
export class PassageTranslationService {
  private readonly http = inject(HttpClient);

  translate(source: LanguageCode, target: LanguageCode, sentences: string[], product: 'reader' | 'discover' | 'cache'): Observable<string[]> {
    const cached = product === 'cache';
    const base = cached ? AppConstants.PUBLIC_URL : AppConstants.API_URL;
    const url = `${base}/${cached ? 'discover' : product}/translate/${source}/${target}`;
    return this.http.post<{lines: string[]}>(url, sentences, {withCredentials: !cached}).pipe(map(({lines}) => {
      if ((!cached || lines.length) && lines.length !== sentences.length) throw new Error('Incomplete translation');
      return lines;
    }));
  }
}
