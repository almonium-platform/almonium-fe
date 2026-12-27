import {Component, computed, inject, signal, OnDestroy} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {catchError, combineLatest, map, of, tap} from 'rxjs';
import {PageSeoService} from '../../../shared/seo/page-seo.service';
import {ReadService} from '../read.service';
import {BookCoverComponent} from '../book-cover/book-cover.component';
import {editionKind, editionKindWord} from '../edition-kind';
import {languageName} from '../summaries/summary.model';
import {startingPoint} from './directory';
import {DirectoryService} from './directory.service';

@Component({
  imports: [RouterLink, BookCoverComponent],
  templateUrl: './collection.component.html',
  styleUrl: './collection.component.less',
})
export class CollectionComponent implements OnDestroy {
  private readonly route = inject(ActivatedRoute);
  private readonly seo = inject(PageSeoService);
  protected readonly directory = inject(DirectoryService);
  protected readonly languageName = languageName;
  protected readonly kindWord = editionKindWord;
  protected readonly language = signal('');
  protected readonly level = signal('');
  protected readonly kind = signal('');
  protected readonly page = toSignal(combineLatest([
    this.route.paramMap, this.directory.index, inject(ReadService).getBooks(),
  ]).pipe(
    map(([params, index, books]) => {
      const slug = params.get('slug');
      const authorPage = this.route.snapshot.data['author'] === true;
      const author = authorPage ? index.authors.find(a => a.slug === slug) : undefined;
      const series = authorPage ? undefined : index.series.find(s => s.slug === slug);
      const group = author ?? series;
      if (!group) return null;
      const editions = books.filter(b => group.works.includes(b.workSlug));
      return {group, author, series, editions,
        languages: [...new Set(editions.map(b => b.language))].sort(),
        levels: [...new Set(editions.filter(b => !b.levelProvisional).map(b => b.cefrLevel))].sort(),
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
  protected readonly filtered = computed(() => this.page()?.editions.filter(b =>
    (!this.language() || this.language() === String(b.language)) &&
    (!this.level() || (!b.levelProvisional && this.level() === String(b.cefrLevel))) &&
    (!this.kind() || this.kind() === editionKind(b.editionType))) ?? []);
  protected readonly titles = computed(() => this.page()?.group.works.flatMap((slug, i) => {
    const books = this.filtered().filter(b => b.workSlug === slug)
      .sort((a, b) => Number(b.editionType === 'original') - Number(a.editionType === 'original') || a.language.localeCompare(b.language));
    return books.length ? [{first: books[0], books, number: i + 1}] : [];
  }) ?? []);
  protected readonly start = computed(() => startingPoint(this.filtered()));
  ngOnDestroy(): void { this.seo.clear(); }
}
