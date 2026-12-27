import {ChangeDetectionStrategy, Component, inject, OnDestroy} from '@angular/core';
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
  imports: [BookCoverComponent, LibraryNavComponent, RouterLink],
  templateUrl: './series.component.html',
  styleUrl: './series.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeriesComponent implements OnDestroy {
  private readonly seo = inject(PageSeoService);
  private readonly directory = inject(DirectoryService);
  private readonly library = inject(ReadService);
  protected readonly retry = new Subject<void>();

  /** Undefined while loading, null when it could not be. */
  protected readonly shelf = toSignal(this.retry.pipe(
    startWith(undefined),
    switchMap(() => combineLatest([this.directory.index, this.library.getBooks()]).pipe(
      map(([directory, books]) => seriesShelf(directory, books)),
      catchError(() => of(null)), startWith(undefined),
    )),
  ));

  constructor() {
    this.seo.describe({
      title: $localize`Book series` + ' · Almonium',
      description: $localize`Classic book series to read in the original, at your level or beside a translation.`,
      path: '/series',
    });
  }

  ngOnDestroy(): void { this.seo.clear(); }
}
