import {ChangeDetectionStrategy, Component, inject, input, signal} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {Bookmark, Layers, LucideAngularModule} from 'lucide-angular';
import {Observable, catchError, distinctUntilChanged, map, of, startWith, switchMap} from 'rxjs';
import {CardgameApiService} from '../../games/cardgame/cardgame-api.service';
import {LanguageNameService} from '../../services/language-name.service';
import {partOfSpeechLabel} from '../discover/entry-shape';
import {translationLine} from '../discover/translation-line';
import {Book, ratedLevel} from '../read/book.model';
import {BookCoverComponent} from '../read/book-cover/book-cover.component';
import {ReadService} from '../read/read.service';
import {wordsAsLabel} from '../shared-link/count-words';
import {SharedWord} from '../shared-link/shared-link.model';
import {SharedLinkService} from '../shared-link/shared-link.service';
import {ChatEmbed} from './chat-embed';

interface Preview {
  title: string;
  detail?: string;
  label?: string;
  badge?: string;
  example?: string;
  sample?: {entry: string; meaning: string}[];
  game?: {status: string; seats: boolean[]};
  book?: Book;
}

function meaning(word: SharedWord): string {
  return word.translations.length ? translationLine(word.translations) : word.selectedSense?.trim().replace(/^\d+:\s+/, '') ?? '';
}

@Component({
  selector: 'app-chat-embed',
  imports: [BookCoverComponent, LucideAngularModule],
  host: {'[class.rich]': '!embed().picture'},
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
        } @else if (preview?.game) {
          <span class="playing-card" aria-hidden="true">
            <img src="assets/img/cardgame/seven_part_trilogy.webp" alt="" />
          </span>
        }
        <span class="copy">
          @if (preview?.label; as label) {
            <span class="label">
              @if (link.kind === 'card' || link.kind === 'deck') {
                <lucide-icon [img]="icons[link.kind]" [size]="15" aria-hidden="true" />
                <span class="visually-hidden">{{ labels[link.kind] }}</span>
              }
              {{ label }}
              @if (preview?.badge; as badge) { <span class="level">{{ badge }}</span> }
              <span class="arrow" aria-hidden="true">↗</span>
            </span>
          } @else {
            <span class="label">{{ labels[link.kind] }}@if (link.language; as language) { · {{ language }} }</span>
          }
          @if (preview && (!link.picture || failedImage() === link.picture)) {
            <strong [class.headword]="link.kind === 'card'" dir="auto">{{ preview.title }}</strong>
            @if (preview.detail) { <span class="detail" dir="auto">{{ preview.detail }}</span> }
          }
        </span>
        @if (!preview?.label) { <span class="arrow" aria-hidden="true">↗</span> }
      </span>
      @if (preview?.book?.hook; as hook) { <span class="hook" dir="auto">{{ hook }}</span> }
      @if (preview?.example; as example) {
        <span class="hook"><span class="example" dir="auto">{{ example }}</span></span>
      }
      @if (preview?.sample; as sample) {
        @if (sample.length) {
          <span class="sample">
            @for (word of sample; track $index) {
              <span class="word-pair">
                <bdi>{{ word.entry }}</bdi>
                @if (word.meaning) { <bdi>{{ word.meaning }}</bdi> }
              </span>
            }
          </span>
        }
      }
      @if (preview?.game; as game) {
        <span class="status">
          @if (game.seats.length) {
            <span class="seats" aria-hidden="true">
              @for (taken of game.seats; track $index) { <span [class.taken]="taken"></span> }
            </span>
          }
          {{ game.status }}
        </span>
      }
    </a>
  `,
  styleUrl: './chat-embed.component.less',
})
export class ChatEmbedComponent {
  readonly embed = input.required<ChatEmbed>();
  private readonly languages = inject(LanguageNameService);
  protected readonly icons = {card: Bookmark, deck: Layers};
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

  private preview({kind, id}: ChatEmbed): Observable<Preview> {
    switch (kind) {
      case 'card':
        return this.shares.previewCard(id).pipe(map(({word, language}) => ({
          title: word.entry, label: this.languages.getLanguageName(language), badge: partOfSpeechLabel(word.partOfSpeech),
          detail: meaning(word), example: word.examples.find(item => item.example.trim())?.example ?? word.sourceContext ?? undefined,
        })));
      case 'deck':
        return this.shares.previewDeck(id).pipe(map(deck => deck.status === 'ACTIVE' ? {
          title: deck.title ?? this.labels.deck, label: this.languages.getLanguageName(deck.language),
          badge: wordsAsLabel(deck.words.length),
          sample: deck.words.slice(0, 3).map(word => ({entry: word.entry, meaning: meaning(word)})),
        } : {title: $localize`This deck is no longer shared`}));
      case 'book':
        return this.books.getPublicBook(id).pipe(map(book => ({
          title: book.title, detail: book.author, book,
          label: this.languages.getLanguageName(book.language), badge: ratedLevel(book) ?? undefined,
        })));
      case 'game':
        return this.games.room(id).pipe(map(room => ({
          title: $localize`Forbidden Library`, label: this.labels.game,
          game: {
            status: room.status === 'FINISHED' ? $localize`Game over` :
              room.status === 'ACTIVE' ? $localize`In progress` :
                $localize`${room.players.length} of ${room.seats} seats taken`,
            seats: room.status === 'LOBBY' ? Array.from({length: room.seats}, (_, i) => i < room.players.length) : [],
          },
        })));
      default:
        return of({title: id});
    }
  }
}
