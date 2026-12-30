import {LoadingIndicatorComponent} from '../../../shared/loading-indicator/loading-indicator.component';
import {LibraryLanguageService} from '../library-language.service';
import {LibraryLanguagesComponent} from '../library-languages.component';
import {NgTemplateOutlet} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, inject, OnDestroy, signal} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRoute, Router, RouterLink} from '@angular/router';
import {catchError, map, of, startWith, Subject, switchMap} from 'rxjs';
import {LanguageNameService} from '../../../services/language-name.service';
import {PageSeoService} from '../../../shared/seo/page-seo.service';
import {SharedLucideIconsModule} from '../../../shared/shared-lucide-icons.module';
import {LibraryNavComponent} from '../library-nav.component';
import {AuthorFilter, authorLanguages, authorShelf} from './directory';
import {DirectoryService} from './directory.service';

/** Everyone on the shelf by face and name: the way into the library for a reader who knows whom, not what, to read. */
@Component({
  selector: 'app-authors',
  imports: [LoadingIndicatorComponent, LibraryLanguagesComponent, LibraryNavComponent, NgTemplateOutlet, RouterLink, SharedLucideIconsModule],
  templateUrl: './authors.component.html',
  styleUrl: './authors.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthorsComponent implements OnDestroy {
  private readonly seo = inject(PageSeoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly directory = inject(DirectoryService);
  protected readonly names = inject(LanguageNameService);

  protected readonly retry = new Subject<void>();

  /** Undefined while loading, null when it could not be. */
  protected readonly shelf = toSignal(this.retry.pipe(
    startWith(undefined),
    switchMap(() => this.directory.authors.pipe(
      map(shelf => ({...shelf, languages: authorLanguages(shelf)})),
      catchError(() => of(null)), startWith(undefined),
    )),
  ));

  /** Kept in the address, so an author opened from a narrowed shelf comes back to it. */
  private readonly browsing = inject(LibraryLanguageService);
  private readonly search = signal(this.filterInAddress());
  protected readonly filter = computed(() => ({...this.search(), language: this.browsing.tag()}));
  protected readonly shown = computed(() => {
    const shelf = this.shelf();
    return shelf ? authorShelf(shelf, this.filter()) : [];
  });
  /** Who wrote in the chosen language, and who is translated into it: a learner looks for the first. */
  protected readonly groups = computed(() => {
    const tiles = this.shown();
    const {language} = this.filter();
    if (!language) return [{title: '', tiles}];
    const name = this.names.getLanguageName(language.toUpperCase());
    return [
      {title: $localize`Wrote in ${name}`, tiles: tiles.filter(tile => tile.native)},
      {title: $localize`Translated into ${name}`, tiles: tiles.filter(tile => !tile.native)},
    ].filter(group => group.tiles.length);
  });

  constructor() {
    this.seo.describe({
      title: $localize`Authors` + ' · Almonium',
      description: $localize`Classic authors to read in the original, at your level or beside a translation.`,
      path: '/authors',
    });
  }

  protected narrow(change: Partial<AuthorFilter>): void {
    const {language: selection, ...search} = change;
    if (selection !== undefined) this.browsing.choose(selection);
    this.search.update(filter => ({...filter, ...search}));
    const {term, language, order} = this.filter();
    void this.router.navigate([], {
      relativeTo: this.route, replaceUrl: true,
      queryParams: {q: term || null, lang: language || null, sort: order === 'name' ? null : order},
    });
  }

  private filterInAddress(): Omit<AuthorFilter, 'language'> {
    const params = this.route.snapshot.queryParamMap;
    const order = params.get('sort');
    const language = params.get('lang');
    if (language !== null) this.browsing.choose(language);
    return {
      term: params.get('q') ?? '',
      order: order === 'books' || order === 'year' ? order : 'name',
    };
  }

  ngOnDestroy(): void { this.seo.clear(); }
}
