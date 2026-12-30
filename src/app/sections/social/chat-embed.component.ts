import {ChangeDetectionStrategy, Component, inject, input, signal} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {Observable, catchError, distinctUntilChanged, map, of, startWith, switchMap} from 'rxjs';
import {CardgameApiService} from '../../games/cardgame/cardgame-api.service';
import {LanguageNameService} from '../../services/language-name.service';
import {Book, ratedLevel} from '../read/book.model';
import {BookCoverComponent} from '../read/book-cover/book-cover.component';
import {ReadService} from '../read/read.service';
import {SharedLinkService} from '../shared-link/shared-link.service';
import {ChatEmbed} from './chat-embed';

interface Preview {
  title: string;
  detail?: string;
  language?: string;
  book?: Book;
}

@Component({
  selector: 'app-chat-embed',
  imports: [BookCoverComponent],
  host: {'[class.book]': "embed().kind === 'book'"},
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let link = embed();
    @let preview = content();
    <a [href]="link.url" target="_blank" rel="noopener noreferrer" (click)="$event.stopPropagation()">
      @if (link.picture && failedImage() !== link.picture) {
        <img class="picture" [src]="link.picture" [alt]="link.id" (error)="failedImage.set(link.picture)" />
      }
      <span class="body">
        @if (preview?.book; as book) {
          <span class="cover" aria-hidden="true">
            <app-book-cover [title]="book.title" [author]="book.author" [workSlug]="book.workSlug" [coverUrl]="book.coverUrl" />
          </span>
        }
        <span class="copy">
          @if (preview?.book; as book) {
            <span class="label">
              {{ languages.getLanguageName(book.language) }}
              @if (level(book); as rating) { <span class="level">{{ rating }}</span> }
              <span class="arrow" aria-hidden="true">↗</span>
            </span>
          } @else {
            <span class="label">{{ labels[link.kind] }}@if (preview?.language; as language) { · {{ language }} }</span>
          }
          @if (preview && (!link.picture || failedImage() === link.picture)) {
            <strong dir="auto">{{ preview.title }}</strong>
            @if (preview.detail) { <span class="detail" dir="auto">{{ preview.detail }}</span> }
          }
        </span>
        @if (!preview?.book) { <span class="arrow" aria-hidden="true">↗</span> }
      </span>
      @if (preview?.book?.hook; as hook) { <span class="hook" dir="auto">{{ hook }}</span> }
    </a>
  `,
  styleUrl: './chat-embed.component.less',
})
export class ChatEmbedComponent {
  readonly embed = input.required<ChatEmbed>();
  protected readonly languages = inject(LanguageNameService);
  protected readonly level = ratedLevel;
  private readonly shares = inject(SharedLinkService);
  private readonly books = inject(ReadService);
  private readonly games = inject(CardgameApiService);
  protected readonly failedImage = signal('');
  protected readonly labels = {
    card: $localize`Shared card`, deck: $localize`Shared deck`, game: $localize`Game invite`,
    word: $localize`Dictionary`, sense: $localize`Meaning`, book: $localize`Book`,
  };
  protected readonly content = toSignal(toObservable(this.embed).pipe(
    distinctUntilChanged((a, b) => a.url === b.url),
    switchMap(link => this.preview(link).pipe(
      catchError(() => of({title: $localize`Preview unavailable`} as Preview)),
      startWith(null),
    )),
  ));

  private preview({kind, id, language}: ChatEmbed): Observable<Preview> {
    switch (kind) {
      case 'card':
        return this.shares.previewCard(id).pipe(map(({word, language}) => ({
          title: word.entry, language, detail: word.selectedSense ?? word.translations.join(' · '),
        })));
      case 'deck':
        return this.shares.previewDeck(id).pipe(map(deck => deck.status === 'ACTIVE' ? {
          title: deck.title ?? this.labels.deck, language: deck.language ?? undefined,
          detail: deck.words.slice(0, 4).map(word => word.entry).join(' · ') + (deck.words.length > 4 ? ' …' : ''),
        } : {title: $localize`This deck is no longer shared`}));
      case 'book':
        return this.books.getPublicBook(id).pipe(map(book => ({
          title: book.title, detail: book.author, book,
        })));
      case 'game':
        return this.games.room(id).pipe(map(room => ({
          title: $localize`Forbidden Library`,
          detail: room.status === 'FINISHED' ? $localize`Game over` :
            room.status === 'ACTIVE' ? $localize`In progress` :
              $localize`${room.players.length} of ${room.seats} seats taken`,
        })));
      default:
        return of({title: id, language});
    }
  }
}
