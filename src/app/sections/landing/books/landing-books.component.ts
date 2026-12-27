import {ChangeDetectionStrategy, Component, computed, inject, signal} from '@angular/core';
import {toSignal} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {catchError, of} from 'rxjs';
import {BookCoverComponent} from '../../read/book-cover/book-cover.component';
import {CoverArtService} from '../../read/book-cover/cover-art.service';
import {Book} from '../../read/book.model';
import {putForward} from '../../read/quiet-books';
import {ReadService} from '../../read/read.service';

// Alternate ink colours, close-ups and wider scenes across the loop. The catalogue supplies each live edition.
const FEATURED_WORKS = [
  'alices-adventures-in-wonderland', 'der-prozess', 'les-trois-mousquetaires', 'cuentos-de-la-selva',
  'le-avventure-di-pinocchio', 'shelley-frankenstein', 'tini-zabutykh-predkiv', 'the-phantom-of-the-opera',
  'pride-and-prejudice', 'iracema', 'the-adventures-of-sherlock-holmes', 'der-schimmelreiter',
  'max-havelaar', 'jenny',
];
const FEATURED_RANK = new Map(FEATURED_WORKS.map((slug, index) => [slug, index]));

function editionRank(book: Book): number {
  if (book.editionType === 'original') return 0;
  return book.isTranslation ? 2 : 1;
}

function oneEditionPerWork(books: readonly Book[]): Book[] {
  const works = new Map<string, Book>();
  for (const book of books) {
    const current = works.get(book.workSlug);
    if (!current || editionRank(book) < editionRank(current)) {
      works.set(book.workSlug, book);
    }
  }
  return [...works.values()];
}

@Component({
  selector: 'app-landing-books',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BookCoverComponent, RouterLink],
  templateUrl: './landing-books.component.html',
  styleUrl: './landing-books.component.less',
})
export class LandingBooksComponent {
  private readonly coverArt = inject(CoverArtService);
  protected readonly books = toSignal(inject(ReadService).getBooks().pipe(catchError(() => of(null))));

  constructor() {
    this.coverArt.warm();
  }

  protected readonly shelf = computed(() =>
    // the strip puts books forward, so a quiet language is left off it; the search below still finds them
    oneEditionPerWork(putForward(this.books() ?? [], false))
      .map(book => ({
        book,
        hasCover: Boolean(this.coverArt.for(book.workSlug) ?? book.coverUrl),
        rank: FEATURED_RANK.get(book.workSlug) ?? FEATURED_WORKS.length,
      }))
      .sort((a, b) => Number(b.hasCover) - Number(a.hasCover)
        || a.rank - b.rank
        || a.book.title.localeCompare(b.book.title))
      .slice(0, FEATURED_WORKS.length)
      .map(({book}) => book),
  );

  protected readonly query = signal('');
  protected readonly term = computed(() => this.query().trim());
  protected readonly hits = computed(() => {
    const term = this.term().toLowerCase();
    if (!term) return [];
    const matches = (this.books() ?? []).filter(book => `${book.title} ${book.author}`.toLowerCase().includes(term));
    return oneEditionPerWork(matches).slice(0, 5);
  });
}
