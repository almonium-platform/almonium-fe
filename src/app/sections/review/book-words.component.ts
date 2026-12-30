import {ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, inject} from '@angular/core';
import {RouterLink} from '@angular/router';
import {Subscription} from 'rxjs';
import {BookCoverComponent} from '../read/book-cover/book-cover.component';
import {passageOf} from '../discover/book-examples';
import {BookWord, ReviewBook, savedChapters} from './book-words';
import {ReviewService} from './review.service';

@Component({
  selector: 'app-book-words',
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [BookCoverComponent, RouterLink],
  templateUrl: './book-words.component.html',
  styleUrl: './book-words.component.less',
})
export class BookWordsComponent implements OnChanges, OnDestroy {
  @Input({required: true}) language!: string;
  @Input() bookId?: string;
  @Input() sequence?: number;
  @Input() revision = 0;
  @Output() reviewDue = new EventEmitter<string>();
  private readonly cd = inject(ChangeDetectorRef);
  private readonly service = inject(ReviewService);
  private request?: Subscription;
  protected books: ReviewBook[] = [];
  protected selected?: ReviewBook;
  protected words: BookWord[] = [];
  protected chapters: ReturnType<typeof savedChapters> = [];
  protected practice: BookWord[] = [];
  protected index = 0;
  protected revealed = false;
  protected loading = false;
  protected failed = false;
  protected readonly untitled = $localize`Untitled book`;
  protected readonly passageOf = passageOf;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['sequence'] && Object.keys(changes).length === 1) {
      this.group();
    } else {
      this.books = [];
      this.load();
    }
  }

  ngOnDestroy(): void {
    this.request?.unsubscribe();
  }

  protected load(book?: ReviewBook): void {
    this.request?.unsubscribe();
    if (this.selected && !book && this.books.length) {
      this.selected = undefined;
      this.words = [];
      this.group();
      this.failed = false;
      this.loading = false;
      return;
    }
    this.selected = book;
    this.failed = false;
    this.loading = true;
    this.words = [];
    this.group();
    const id = book?.bookId ?? this.bookId;
    const error = () => { this.loading = false; this.failed = true; this.cd.markForCheck(); };
    if (id) {
      this.request = this.service.bookWords(this.language, id).subscribe({
        next: words => { this.words = words; this.group(); this.loading = false; this.cd.markForCheck(); }, error,
      });
    } else {
      this.request = this.service.books(this.language).subscribe({
        next: books => { this.books = books; this.loading = false; this.cd.markForCheck(); }, error,
      });
    }
  }

  protected practise(items: BookWord[]): void {
    this.practice = items;
    this.index = 0;
    this.revealed = false;
  }

  private group(): void {
    this.practise([]);
    this.chapters = this.bookId
      ? savedChapters(this.words.filter(word => word.sequence === this.sequence))
      : savedChapters(this.words);
  }
}
