import {HttpClient} from '@angular/common/http';
import {ChangeDetectionStrategy, Component, inject, OnDestroy} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {catchError, defer, map, of, startWith, switchMap, tap} from 'rxjs';
import {AppConstants} from '../../../app.constants';
import {httpStatus, isUnavailableInCountry} from '../../../shared/http-error';
import {expectArray} from '../../../shared/runtime-validation';
import {PageSeoService} from '../../../shared/seo/page-seo.service';
import {BookCoverComponent} from '../book-cover/book-cover.component';
import {UnavailableInCountryComponent} from '../unavailable/unavailable-in-country.component';
import {parseSummary, parseSummaryTitle} from './summary.model';

@Component({
  selector: 'app-summaries',
  imports: [RouterLink, BookCoverComponent, UnavailableInCountryComponent],
  templateUrl: './summaries.component.html',
  styleUrl: './summaries.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SummariesComponent implements OnDestroy {
  private readonly seo = inject(PageSeoService);
  private readonly http = inject(HttpClient);
  private readonly url = AppConstants.PUBLIC_URL + '/summaries';

  protected readonly page = toSignal(inject(ActivatedRoute).paramMap.pipe(
    switchMap(params => {
      this.seo.clear();
      const slug = params.get('workSlug');
      return defer(() => slug ? this.detail(slug) : this.index()).pipe(
        startWith({kind: 'loading'} as const),
        catchError((error: unknown) => of({
          kind: 'error' as const,
          blocked: isUnavailableInCountry(error),
          missing: httpStatus(error) === 404,
        })),
      );
    }),
  ));

  private index() {
    return this.http.get<unknown>(this.url).pipe(
      map(value => ({kind: 'index' as const, books: expectArray(value, 'summaries').map(parseSummaryTitle)})),
      tap(() => this.seo.describe({
        title: 'Book summaries by chapter | Almonium',
        description: 'Read the plot in a minute, catch up on a chapter or jump straight into the original book.',
        path: '/summaries',
      })),
    );
  }

  private detail(slug: string) {
    return this.http.get<unknown>(this.url + '/' + encodeURIComponent(slug)).pipe(
      map(parseSummary),
      tap(({book, nutshell, language}) => {
        const title = book.title + ' summary by chapter | Almonium';
        const path = '/summaries/' + book.workSlug;
        this.seo.describe({
          title, path, description: nutshell, image: book.coverUrl,
          structuredData: {
            '@type': 'Article', headline: book.title + ' summary', inLanguage: language,
            url: PageSeoService.url(path),
            about: {
              '@type': 'Book', name: book.title, author: {'@type': 'Person', name: book.author},
              url: PageSeoService.url('/books/' + book.editionSlug),
            },
          },
        });
      }),
      map(summary => ({kind: 'detail' as const, ...summary})),
    );
  }

  protected jump(list: HTMLElement, picker: HTMLSelectElement): void {
    const heading = list.querySelectorAll('h3').item(picker.selectedIndex - 1);
    if (!heading) return;
    heading.focus({preventScroll: true});
    heading.scrollIntoView({block: 'start'});
    picker.selectedIndex = 0;
  }

  ngOnDestroy(): void {
    this.seo.clear();
  }
}
