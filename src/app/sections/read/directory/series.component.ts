import {LoadingIndicatorComponent} from '../../../shared/loading-indicator/loading-indicator.component';
import {LibraryLanguageService} from '../library-language.service';
import {LibraryLanguagesComponent} from '../library-languages.component';
import {ChangeDetectionStrategy, Component, computed, inject, OnDestroy} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {catchError, combineLatest, map, of, startWith, Subject, switchMap} from 'rxjs';
import {PageSeoService} from '../../../shared/seo/page-seo.service';
import {BookCoverComponent} from '../book-cover/book-cover.component';
import {LibraryNavComponent} from '../library-nav.component';
import {ReadService} from '../read.service';
import {seriesShelf} from './directory';
import {DirectoryService} from './directory.service';

/** Every series by its covers. Too few to search or sort, so it does neither. */
@Component({
  selector: 'app-series',
  imports: [LoadingIndicatorComponent, LibraryLanguagesComponent, BookCoverComponent, LibraryNavComponent, RouterLink],
  templateUrl: './series.component.html',
  styleUrl: './series.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeriesComponent implements OnDestroy {
  private readonly seo = inject(PageSeoService);
  private readonly directory = inject(DirectoryService);
  private readonly library = inject(ReadService);
  protected readonly retry = new Subject<void>();

  protected readonly browsing = inject(LibraryLanguageService);

  /** Undefined while loading, null when it could not be. */
  protected readonly shelf = toSignal(this.retry.pipe(
    startWith(undefined),
    switchMap(() => combineLatest([this.directory.index, this.library.getBooks()]).pipe(
      map(([directory, books]) => {
        const works = new Set(directory.series.flatMap(series => series.works));
        const editions = books.filter(book => works.has(book.workSlug));
        const counts = new Map<string, number>();
        for (const series of directory.series) {
          const languages = editions.filter(book => series.works.includes(book.workSlug)).map(book => book.language.toLowerCase());
          for (const language of new Set(languages)) counts.set(language, (counts.get(language) ?? 0) + 1);
        }
        const languages = [...counts].map(([language, count]) => ({language, count})).sort((a, b) => b.count - a.count);
        return {directory, editions, languages};
      }),
      catchError(() => of(null)), startWith(undefined),
    )),
  ));

  protected readonly tiles = computed(() => {
    const data = this.shelf();
    const tag = this.browsing.tag();
    return data ? seriesShelf(data.directory, data.editions.filter(book => !tag || book.language.toLowerCase() === tag)) : [];
  });

  constructor() {
    this.seo.describe({
      title: $localize`Book series` + ' · Almonium',
      description: $localize`Classic book series to read in the original, at your level or beside a translation.`,
      path: '/series',
    });
  }

  ngOnDestroy(): void { this.seo.clear(); }
}
