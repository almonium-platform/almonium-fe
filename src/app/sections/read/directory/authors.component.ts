import {ChangeDetectionStrategy, Component, computed, inject, OnDestroy, signal} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {catchError, map, of, startWith, Subject, switchMap} from 'rxjs';
import {SharedLucideIconsModule} from '../../../shared/shared-lucide-icons.module';
import {PageSeoService} from '../../../shared/seo/page-seo.service';
import {LibraryNavComponent} from '../library-nav.component';
import {authorShelf} from './directory';
import {DirectoryService} from './directory.service';

@Component({
  imports: [LibraryNavComponent, RouterLink, SharedLucideIconsModule],
  templateUrl: './authors.component.html',
  styleUrl: './authors.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthorsComponent implements OnDestroy {
  protected readonly directory = inject(DirectoryService);
  private readonly seo = inject(PageSeoService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly retry = new Subject<void>();
  protected readonly authors = toSignal(this.retry.pipe(
    startWith(undefined),
    switchMap(() => this.directory.index.pipe(
      map(index => index.authors), catchError(() => of(null)), startWith(undefined),
    )),
  ));
  protected readonly term = signal(this.route.snapshot.queryParamMap.get('q') ?? '');
  protected readonly mostBooks = signal(this.route.snapshot.queryParamMap.get('sort') === 'books');
  protected readonly shown = computed(() => authorShelf(this.authors() ?? [], this.term(), this.mostBooks()));

  constructor() {
    this.seo.describe({
      title: 'Authors | Almonium',
      description: 'Browse authors by name and explore their books, translations and reading guides.',
      path: '/authors',
    });
  }

  protected filter(term: string, mostBooks: boolean): void {
    this.term.set(term);
    this.mostBooks.set(mostBooks);
    void this.router.navigate([], {
      relativeTo: this.route, replaceUrl: true,
      queryParams: {q: term || null, sort: mostBooks ? 'books' : null},
    });
  }

  ngOnDestroy(): void { this.seo.clear(); }
}
