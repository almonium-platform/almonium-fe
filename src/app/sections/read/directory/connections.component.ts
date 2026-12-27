import {Component, computed, inject, input} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {catchError, EMPTY, switchMap} from 'rxjs';
import {ReadService} from '../read.service';
import {DirectoryService} from './directory.service';
import {nextWork, preferred, sequence} from './directory';
import {Book} from '../book.model';

@Component({
  selector: 'app-connections',
  imports: [RouterLink],
  styles: [`
    a { color: var(--brand-margin); text-underline-offset: .2em; }
    .series { display: block; margin-top: .4rem; }
    nav { display:flex; gap:.65rem 1.25rem; flex-wrap:wrap; margin-top:1rem; line-height:1.5; }
    nav strong { width:100%; font:600 1.2rem var(--font-family-reading); }
  `],
  template: `
    @if (mode() === 'byline') {
      @for (person of authors(); track person.slug; let first = $first) {
        @if (!first) { · }
        <a [routerLink]="['/works/authors', person.slug]">{{ authors().length === 1 ? byline() || person.name : person.name }}</a>
      } @empty { {{ byline() }} }
      @for (s of series(); track s.slug) {
        <a class="series" [routerLink]="['/works/series', s.slug]">{{ s.name }} ·
          @if (s.order === 'ordered') { <ng-container i18n>Book {{ s.position }} of {{ s.total }}</ng-container> }
          @else { <ng-container i18n>{{ s.works.length }} on the shelf</ng-container> }
        </a>
      }
    } @else {
      @for (item of next(); track item.series.slug) {
        <nav><strong i18n>Continue the series</strong>
          <a [routerLink]="['/books', item.book.editionSlug]">{{ item.book.title }} · {{ item.book.language }} →</a>
          <a [routerLink]="['/works/series', item.series.slug]">{{ item.series.name }}</a>
        </nav>
      }
      @if (mode() === 'more') {
        @for (group of related(); track group.author.slug) {
          <nav><strong i18n>More by {{ group.author.name }}</strong>
            @for (b of group.books; track b.workSlug) {
              <a [routerLink]="['/books', b.editionSlug]">{{ b.title }} · {{ b.language }}</a>
            }
            <a [routerLink]="['/works/authors', group.author.slug]" i18n>All works →</a>
          </nav>
        }
      }
    }
  `,
})
export class ConnectionsComponent {
  readonly mode = input.required<'byline' | 'more' | 'next'>();
  readonly book = input<Book>();
  readonly summary = input<Pick<Book, 'author' | 'workSlug'>>();
  readonly edition = input<string>();
  private readonly service = inject(ReadService);
  private readonly index = inject(DirectoryService).index;
  private readonly directory = toSignal(this.index.pipe(catchError(() => EMPTY)));
  // The byline never needs the full shelf. Defer until a related title needs resolving.
  private readonly shelf = toSignal(toObservable(this.mode).pipe(
    switchMap(mode => mode === 'byline' ? EMPTY : this.index), switchMap(() => this.service.getBooks()), catchError(() => EMPTY),
  ), {initialValue: [] as Book[]});
  private readonly current = computed(() => this.book() ?? this.shelf().find(b => b.editionSlug === this.edition()));
  protected readonly byline = computed(() => this.summary()?.author ?? this.current()?.author);
  protected readonly work = computed(() => this.summary()?.workSlug ?? this.current()?.workSlug ?? '');
  protected readonly authors = computed(() => this.directory()?.authors.filter(a => a.works.includes(this.work())) ?? []);
  protected readonly series = computed(() => this.directory()?.series.filter(s => s.works.includes(this.work())).map(s => ({
    ...s, position: sequence(s).findIndex(v => v.workSlug === this.work()) + 1, total: sequence(s).length,
  })) ?? []);
  private resolve(slug: string): Book | undefined {
    const current = this.current();
    return current && preferred(this.shelf().filter(b => b.workSlug === slug), current);
  }
  protected readonly next = computed(() => this.series().flatMap(series => {
    const slug = nextWork(series, this.work());
    const book = slug && this.resolve(slug);
    return book ? [{series, book}] : [];
  }));
  protected readonly related = computed(() => this.authors().filter(a => a.works.length > 1).map(author => ({
    author, books: author.works.filter(w => w !== this.work() && !this.next().some(n => n.book.workSlug === w)).map(w => this.resolve(w)).filter((b): b is Book => !!b).slice(0, 3),
  })));
}
