import {HttpClient} from '@angular/common/http';
import {ChangeDetectionStrategy, Component, OnDestroy, afterRenderEffect, inject} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {catchError, map, of, startWith, switchMap} from 'rxjs';
import {LanguageNameService} from '../../services/language-name.service';
import {PageSeoService} from '../../shared/seo/page-seo.service';
import {studioLanguages} from './coverage';

interface Article {
  title: string;
  rule: string;
  clue: string;
  pitfall: string;
  examples: {text: string; focus: string; why: string}[];
}

@Component({
  selector: 'app-grammar-article',
  imports: [RouterLink],
  templateUrl: './grammar-article.component.html',
  styleUrl: './grammar-article.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GrammarArticleComponent implements OnDestroy {
  private readonly seo = inject(PageSeoService);
  private readonly names = inject(LanguageNameService);
  private readonly http = inject(HttpClient);
  protected readonly page = toSignal(inject(ActivatedRoute).paramMap.pipe(switchMap(params => {
    const lang = params.get('language')?.toLowerCase() ?? '';
    const slug = params.get('topic') ?? '';
    if (!/^[a-z]{2,3}$/.test(lang) || !/^[a-z0-9-]+$/.test(slug)) return of(null);
    return this.http.get<Record<string, Article>>(
      `${studioLanguages}grammar/${lang}/`, {withCredentials: false, timeout: 15000},
    ).pipe(
      map(articles => {
        if (!Object.hasOwn(articles, slug)) return null;
        const article = articles[slug];
        const examples = article.examples.map(example => {
          const start = example.text.indexOf(example.focus);
          return {...example, before: example.text.slice(0, start), after: example.text.slice(start + example.focus.length)};
        });
        return {article, examples, lang, slug, name: this.names.getLanguageName(lang.toUpperCase())};
      }),
      catchError(() => of(null)),
      startWith(undefined),
    );
  })));
  constructor() {
    afterRenderEffect(() => {
      const page = this.page();
      if (page) {
        window.scrollTo({top: 0, behavior: 'instant'});
        this.seo.describe({title: `${page.article.title} · ${page.name} · Almonium`, description: page.article.rule, path: `/languages/${page.lang}/grammar/${page.slug}`});
      } else this.seo.clear();
    });
  }

  ngOnDestroy(): void {
    this.seo.clear();
  }
}
