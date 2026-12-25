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
import {languageName, parseSummary, parseSummaryTitle, summaryPageTitle, summaryPath} from './summary.model';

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
      return defer(() => slug ? this.detail(slug, params.get('language')) : this.index()).pipe(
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

  private detail(slug: string, language: string | null) {
    const address = this.url + '/' + encodeURIComponent(slug) + (language ? '/' + encodeURIComponent(language) : '');
    return this.http.get<unknown>(address).pipe(
      map(parseSummary),
      map(summary => {
        const {book, original} = summary;
        // every language the guide can be read in, the book's own first
        const versions = [original, ...book.translations].map(tag => ({
          language: tag,
          name: languageName(tag),
          path: summaryPath(book.workSlug, tag, original),
          current: tag.toLowerCase() === summary.language.toLowerCase(),
        }));
        return {kind: 'detail' as const, ...summary, versions, translated: !versions[0].current};
      }),
      tap(({book, nutshell, language, versions}) => {
        const path = versions.find(version => version.current)?.path ?? '/summaries/' + book.workSlug;
        this.seo.describe({
          title: summaryPageTitle(book.title, language), path, description: nutshell, image: book.coverUrl,
          alternates: versions.length > 1 ? versions.map(({language, path}) => ({language, path})) : [],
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
