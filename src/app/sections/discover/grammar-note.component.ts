import {RouterLink} from '@angular/router';
import {AsyncPipe} from '@angular/common';
import {HttpClient} from '@angular/common/http';
import {Component, Injectable, computed, inject, input} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {EMPTY, Observable, catchError, expand, filter, map, of, shareReplay, switchMap, take, timeout, timer} from 'rxjs';
import {AppConstants} from '../../app.constants';
import {LanguageCode} from '../../models/language.enum';
import {UserInfoService} from '../../services/user-info.service';
import type {ContextGrammar} from './discover-breakdown.service';

interface Translation {
  status: string;
  notes?: ContextGrammar[];
}

@Injectable({providedIn: 'root'})
class GrammarTranslations {
  private readonly http = inject(HttpClient);
  private readonly passages = new Map<string, Observable<Translation>>();

  read(ref: string, target: LanguageCode, member: boolean): Observable<Translation> {
    const base = member ? AppConstants.API_URL : AppConstants.PUBLIC_URL;
    const url = `${base}/discover/grammar/${target}`;
    const key = `${url}/${ref}`;
    const saved = this.passages.get(key);
    if (saved) return saved;

    const request = this.http.post<Translation>(url, {ref}, {withCredentials: member});
    const result = request.pipe(
      expand(response => response.status === 'pending' ? timer(2000).pipe(switchMap(() => request)) : EMPTY),
      filter(response => response.status !== 'pending'),
      take(1),
      timeout(120000),
      map(response => {
        if (response.status !== 'completed') this.passages.delete(key);
        return response;
      }),
      catchError(() => {
        this.passages.delete(key);
        return EMPTY;
      }),
      shareReplay({bufferSize: 1, refCount: true}),
    );
    if (this.passages.size >= 40) this.passages.delete(this.passages.keys().next().value!);
    this.passages.set(key, result);
    return result;
  }
}

@Component({
  selector: 'app-grammar-note',
  imports: [AsyncPipe, RouterLink],
  template: `
    @let local = translated() | async;
    @if (local) {
      <span [attr.lang]="target().toLowerCase()" dir="auto"><strong>{{ local.label }}</strong> {{ local.explanation }}</span>
    }
    <span lang="en" dir="ltr" [class.secondary]="!!local"><strong>{{ note().label }}</strong> {{ note().explanation }}</span>
    @if (note().groups; as groups) {
      <span class="groups">
        @for (group of groups; track $index) {
          <span class="group">
            <span class="role" [attr.lang]="local?.roles?.length ? target().toLowerCase() : 'en'" dir="auto">{{ local?.roles?.[$index] ?? group.label }}</span>
            <bdi [attr.lang]="language().toLowerCase()">{{ group.text }}</bdi>
          </span>
        }
      </span>
    }
    @if (note().topics?.length) {
      <span class="lessons" lang="en" dir="ltr">
        @for (topic of note().topics; track topic.id) {
          <a [routerLink]="['/languages', language().toLowerCase(), 'grammar', topic.id]" target="_blank" rel="noopener">
            {{ topic.title }} <span aria-hidden="true">↗</span>
          </a>
        }
      </span>
    }
  `,
  styles: `
    :host { display: block; overflow-wrap: anywhere; }
    span { display: block; text-align: start; }
    strong { display: block; color: var(--brand-primary); font-weight: 600; }
    .groups { display: grid; gap: .45rem; margin-top: .85rem; border-top: 1px solid var(--hairline-color); padding-top: .65rem; }
    .group { display: grid; grid-template-columns: minmax(0, 11rem) minmax(0, 2fr); gap: 1rem; align-items: baseline; }
    .role { font-size: .92em; color: var(--brand-primary); font-weight: 600; }
    bdi { font: 17px/1.45 var(--font-family-reading); }
    @media (max-width: 560px) { .group { grid-template-columns: 2fr 3fr; gap: .65rem; } }
    .lessons { display: flex; flex-wrap: wrap; gap: 0 1rem; margin-top: .35rem; }
    .lessons a { padding-block: .2rem; color: var(--brand-primary); font-weight: 600; text-underline-offset: .2em; }
    .lessons span { display: inline; }
    .secondary { margin-top: .35rem; font-size: .92em; color: var(--subhead-color); }
    .secondary strong { display: inline; color: inherit; margin-inline-end: .25em; }
  `,
})
export class GrammarNoteComponent {
  readonly note = input.required<ContextGrammar>();
  readonly language = input.required<LanguageCode>();
  private readonly translations = inject(GrammarTranslations);
  private readonly users = inject(UserInfoService);
  private readonly profile = toSignal(this.users.userInfo$ ?? of(this.users.currentUserInfo));
  protected readonly target = computed(() => {
    const fluent = this.profile()?.fluentLangs;
    return fluent?.find(code => code !== this.language()) ?? fluent?.[0] ??
      (this.language() === LanguageCode.EN ? LanguageCode.UK : LanguageCode.EN);
  });
  protected readonly translated = computed(() => {
    const {ref, index} = this.note();
    const target = this.target();
    if (!ref || index == null || target === LanguageCode.EN) return EMPTY;
    return this.translations.read(ref, target, !!this.profile()).pipe(map(response => response.notes?.[index]));
  });
}
