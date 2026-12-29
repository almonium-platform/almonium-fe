import {DatePipe} from '@angular/common';
import {Component, computed, inject, input, output, signal} from '@angular/core';
import {Router, RouterLink} from '@angular/router';
import {TuiNotificationService} from '@taiga-ui/core/components';
import {finalize, timer} from 'rxjs';
import {Book, BookshelfView} from './book.model';
import {BookCoverComponent} from './book-cover/book-cover.component';
import {ReadService, ShelfAction} from './read.service';
import {ReaderPositionStorage} from './reader/reader-position-storage.service';

@Component({
  selector: 'app-personal-shelf',
  imports: [BookCoverComponent, DatePipe, RouterLink],
  templateUrl: './personal-shelf.component.html',
  styleUrl: './personal-shelf.component.less',
})
export class PersonalShelfComponent {
  private readonly service = inject(ReadService);
  private readonly positions = inject(ReaderPositionStorage);
  private readonly alerts = inject(TuiNotificationService);
  private readonly router = inject(Router);
  readonly shelf = input.required<BookshelfView>();
  readonly filtered = input.required<Book[]>();
  readonly changed = output<void>();
  readonly certificate = output<Book>();
  readonly tabs = [
    {name: $localize`Reading`, empty: $localize`Books you return to or add to your shelf appear here.`},
    {name: $localize`Favourites`, empty: $localize`Bookmark a book to keep it here.`},
    {name: $localize`Finished`, empty: $localize`Your completed books and certificates will appear here.`},
    {name: $localize`Recent`, empty: $localize`Your last 30 books appear here when you open the reader.`},
  ];
  readonly tab = signal(0);
  readonly selected = signal<Book | null>(null);
  readonly removed = signal<Book | null>(null);
  readonly busy = signal(false);
  readonly dates = computed(() => new Map(this.shelf().finished?.map(item => [item.bookId, item.finishedAt])));
  readonly books = computed(() => {
    const view = this.shelf();
    const byId = new Map(this.filtered().map(book => [book.id, book]));
    if (this.tab() === 0) return view.continueReading.filter(book => byId.has(book.id));
    if (this.tab() === 1) return view.favorites.filter(book => byId.has(book.id));
    const ids = this.tab() === 2 ? [...this.dates().keys()] : view.recent ?? [];
    return ids.flatMap(id => byId.get(id) ?? []);
  });

  reading(book: Book) {
    return this.shelf().continueReading.some(item => item.id === book.id);
  }

  act(book: Book, action: ShelfAction | 'RESET' | 'CLEAR' | 'UNFAVOURITE') {
    if (this.busy()) return;
    if (action === 'RESET' && !confirm($localize`Reset reading progress for this book?`)) return;
    if (action === 'CLEAR' && !confirm($localize`Clear recent books for this language? Your reading positions will stay saved.`)) return;
    const request = action === 'RESET' ? this.service.deleteProgress(book.id)
      : action === 'CLEAR' ? this.service.clearRecent(book.language)
      : action === 'UNFAVOURITE' ? this.service.unfavoriteBook(book.id, book.language)
      : this.service.changeShelf(book.id, action);
    this.busy.set(true);
    request.pipe(finalize(() => this.busy.set(false))).subscribe({
      next: () => {
        this.removed.set(null);
        if (action === 'REMOVE') {
          this.removed.set(book);
          timer(6000).subscribe(() => { if (this.removed() === book) this.removed.set(null); });
        }
        if (action === 'RESET' || action === 'REREAD' || action === 'FINISH') this.positions.forget(`public:${book.editionSlug}`);
        if (action === 'REREAD') void this.router.navigate(['/reader', book.editionSlug]);
        else this.changed.emit();
      },
      error: () => this.alerts.open($localize`Could not update your books. Try again.`, {appearance: 'negative'}).subscribe(),
    });
  }
}
