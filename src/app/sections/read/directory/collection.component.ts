import {LoadingIndicatorComponent} from '../../../shared/loading-indicator/loading-indicator.component';
import {ChangeDetectionStrategy, Component, computed, inject, OnDestroy} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {catchError, combineLatest, map, of, tap} from 'rxjs';
import {PageSeoService} from '../../../shared/seo/page-seo.service';
import {ReadService} from '../read.service';
import {BookCoverComponent} from '../book-cover/book-cover.component';
import {LanguageNameService} from '../../../services/language-name.service';
import {LocalStorageService} from '../../../services/local-storage.service';
import {editionKindWord} from '../edition-kind';
import {sampleLabel} from '../book.model';
import {pagesOf} from '../shelf-filter';
import {languageName} from '../summaries/summary.model';
import {AuthorFollowComponent} from './author-follow.component';
import {Volume, lifeOf, openingLanguage, shelfLanguages, shelfRows, startingPoint} from './directory';
import {DirectoryService} from './directory.service';

@Component({
  imports: [LoadingIndicatorComponent, RouterLink, AuthorFollowComponent, BookCoverComponent],
  templateUrl: './collection.component.html',
  styleUrl: './collection.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CollectionComponent implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly seo = inject(PageSeoService);
  protected readonly directory = inject(DirectoryService);
  protected readonly isAuthor = this.route.snapshot.data['author'] === true;
  /** A chip calls a language by its own name; a sentence calls it by the interface's. */
  protected readonly languageName = languageName;
  protected readonly names = inject(LanguageNameService);
  protected readonly kindWord = editionKindWord;
  protected readonly sampleLabel = sampleLabel;
  protected readonly pagesOf = pagesOf;
  private readonly storage = inject(LocalStorageService);
  private readonly address = toSignal(this.route.queryParamMap);
  protected readonly page = toSignal(combineLatest([
    this.route.paramMap, this.directory.index, inject(ReadService).getBooks(),
  ]).pipe(
    map(([params, index, books]) => {
      const slug = params.get('slug');
      const author = this.isAuthor ? index.authors.find(a => a.slug === slug) : undefined;
      const series = this.isAuthor ? undefined : index.series.find(s => s.slug === slug);
      const group = author ?? series;
      if (!group) return null;
      const editions = books.filter(b => group.works.includes(b.workSlug));
      const written = editions.map(b => b.publicationYear).filter(year => year > 0);
      const [first, last] = [Math.min(...written), Math.max(...written)];
      return {group, author, series, editions,
        life: author ? lifeOf(author.description) : null,
        languages: shelfLanguages(editions),
        count: new Set(editions.map(b => b.workSlug)).size,
        years: !written.length || author ? '' : first === last ? String(first) : first + '–' + last,
        writers: series ? index.authors.filter(a => a.works.some(work => series.works.includes(work))) : [],
        sets: author ? index.series.filter(s => s.works.some(work => author.works.includes(work))) : [],
      };
    }),
    tap(page => {
      this.seo.clear();
      if (!page) return;
      const {author, group} = page;
      this.seo.describe({
        title: group.name + ' · Almonium',
        description: author?.guide ?? $localize`Explore books, translations and adaptations in ${group.name}.`,
        path: '/works/' + (author ? 'authors/' : 'series/') + group.slug,
        image: author?.portrait ? this.directory.portrait(author.portrait) : null,
        structuredData: author ? {'@type': 'Person', name: group.name, alternateName: author.aliases, description: author.guide}
          : {'@type': 'BookSeries', name: group.name},
      });
    }),
    catchError(() => of(null)),
  ));
  /** The language in the address, else the one the reader is learning or last browsed the library in, else the original's. */
  protected readonly language = computed(() => openingLanguage(this.page()?.editions ?? [], [
    this.address()?.get('lang')?.toUpperCase(),
    this.storage.getItem<string>('current_language'), this.storage.getItem<string>('read_visitor_language'),
  ]));
  protected readonly rows = computed(() => {
    const page = this.page();
    return page ? shelfRows(page.group.works, page.editions, this.language(), page.series?.order === 'ordered') : [];
  });
  protected readonly entries = computed(() => {
    const volumes = this.page()?.series?.volumes;
    const rows = this.rows();
    if (!volumes) return rows.map(row => ({row, number: row.number, volume: undefined as Volume | undefined}));
    const byWork = new Map(rows.map(row => [row.book.workSlug, row]));
    return volumes.map((volume, i) => ({
      volume, number: i + 1, row: volume.workSlug ? byWork.get(volume.workSlug) : undefined,
    }));
  });
  /** An author's easiest rated book in the language; a series says its own order. */
  protected readonly start = computed(() => {
    const page = this.page();
    if (!page?.author || page.count < 2) return undefined;
    const work = startingPoint(page.editions.filter(b => String(b.language) === this.language()))?.workSlug;
    return this.rows().find(row => row.book.workSlug === work)?.book;
  });
  ngOnDestroy(): void { this.seo.clear(); }
}
