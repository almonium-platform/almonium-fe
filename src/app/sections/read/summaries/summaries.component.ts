import {LoadingIndicatorComponent} from '../../../shared/loading-indicator/loading-indicator.component';
import {BookGamesComponent} from '../../../games/book-games/book-games.component';
import {LibraryLanguageService} from '../library-language.service';
import {LibraryLanguagesComponent} from '../library-languages.component';
import {LibraryNavComponent} from '../library-nav.component';
import {ConnectionsComponent} from '../directory/connections.component';
import {DirectoryService} from '../directory/directory.service';
import {matchingWorks} from '../directory/directory';
import {Location} from '@angular/common';
import {HttpClient} from '@angular/common/http';
import {ChangeDetectionStrategy, Component, computed, inject, OnDestroy, signal} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {catchError, defer, filter, map, of, startWith, switchMap, take, tap} from 'rxjs';
import {AppConstants} from '../../../app.constants';
import {LanguageNameService} from '../../../services/language-name.service';
import {UserInfoService} from '../../../services/user-info.service';
import {httpStatus, isUnavailableInCountry} from '../../../shared/http-error';
import {expectArray} from '../../../shared/runtime-validation';
import {SharedLucideIconsModule} from '../../../shared/shared-lucide-icons.module';
import {PageSeoService} from '../../../shared/seo/page-seo.service';
import {CoverArtService} from '../book-cover/cover-art.service';
import {BookCoverComponent} from '../book-cover/book-cover.component';
import {UnavailableInCountryComponent} from '../unavailable/unavailable-in-country.component';
import {GuideEdition, SummaryFilter, SummaryTitle, filterSummaries, languageName, levelToMark, parseSummary, parseSummaryTitle, summaryLanguages, summaryPageTitle, summaryPath} from './summary.model';

@Component({
  selector: 'app-summaries',
  imports: [LoadingIndicatorComponent, BookGamesComponent, LibraryLanguagesComponent, LibraryNavComponent, ConnectionsComponent, RouterLink, SharedLucideIconsModule, BookCoverComponent, UnavailableInCountryComponent],
  templateUrl: './summaries.component.html',
  styleUrl: './summaries.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SummariesComponent implements OnDestroy {
  private readonly seo = inject(PageSeoService);
  private readonly http = inject(HttpClient);
  private readonly url = AppConstants.PUBLIC_URL + '/summaries';

  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly covers = inject(CoverArtService);
  protected readonly languageNames = inject(LanguageNameService);

  protected readonly page = toSignal(this.route.paramMap.pipe(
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

  /** The search, language and order are kept in the address, so a guide opened from a narrowed shelf comes back to it. */
  private readonly browsing = inject(LibraryLanguageService);
  private readonly search = signal(this.filterInAddress());
  protected readonly filter = computed(() => ({...this.search(), language: this.browsing.tag()}));
  private readonly books = computed<SummaryTitle[]>(() => {
    const state = this.page();
    return state?.kind === 'index' ? state.books : [];
  });
  protected readonly languages = computed(() => summaryLanguages(this.books()));
  private readonly location = inject(Location);
  private readonly member = toSignal(inject(UserInfoService).userInfo$);
  /** The adapted level pointed out among the places to read a chapter, and whether the reader has just been in it. */
  protected readonly marked = computed(() => {
    const state = this.page();
    if (state?.kind !== 'detail') return null;
    const ownLevel = this.member()?.learners
      .find(learner => learner.language.toLowerCase() === state.language.toLowerCase())?.selfReportedLevel ?? null;
    const edition = levelToMark(state.editions, state.cameFrom, ownLevel);
    return edition && {...edition, visited: edition.editionSlug === state.cameFrom};
  });
  // Only a text search needs the directory to match aliases and series.
  private readonly directoryService = inject(DirectoryService);
  private readonly directory = toSignal(toObservable(this.filter).pipe(
    filter(({term}) => !!term.trim()),
    take(1),
    switchMap(() => this.directoryService.index),
    catchError(() => of(null)),
  ));
  protected readonly shown = computed(() => {
    const index = this.directory();
    return filterSummaries(this.books(), this.filter(), index ? matchingWorks(index, this.filter().term) : undefined);
  });

  protected narrow(change: Partial<SummaryFilter>): void {
    const {language: selection, ...search} = change;
    if (selection !== undefined) this.browsing.choose(selection);
    this.search.update(filter => ({...filter, ...search}));
    const {term, language, order} = this.filter();
    void this.router.navigate([], {
      relativeTo: this.route, replaceUrl: true,
      queryParams: {q: term || null, lang: language || null, sort: order === 'title' ? null : order},
    });
  }

  private filterInAddress(): Omit<SummaryFilter, 'language'> {
    const params = this.route.snapshot.queryParamMap;
    const order = params.get('sort');
    const language = params.get('lang');
    if (language !== null) this.browsing.choose(language);
    return {
      term: params.get('q') ?? '',
      order: order === 'author' || order === 'year' ? order : 'title',
    };
  }

  /** The guide itself, in the language the shelf was narrowed to when that is a translation. */
  protected guidePath(book: SummaryTitle): string {
    const {language} = this.filter();
    return language && book.translations.some(tag => tag.toLowerCase() === language)
      ? summaryPath(book.workSlug, language, book.language ?? '') : '/summaries/' + book.workSlug;
  }

  private index() {
    this.covers.warm();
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
        return {kind: 'detail' as const, ...summary, versions, translated: !versions[0].current, cameFrom: this.editionLeft()};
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

  /** "Read Stave 2, original, C1": the links beside a chapter are heard one at a time, without the line they sit in. */
  protected readLabel(heading: string, edition: GuideEdition, own: boolean, translated: boolean): string {
    const kind = !own ? '' : translated ? $localize`translation` : $localize`original`;
    return [$localize`Read ${heading}:chapter:`, kind, edition.level].filter(Boolean).join(', ');
  }

  /** The edition whose page led here; a book's page says so in the history entry, not in the address. */
  private editionLeft(): string | null {
    const edition = (this.location.getState() as {edition?: unknown} | null)?.edition;
    return typeof edition === 'string' ? edition : null;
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
