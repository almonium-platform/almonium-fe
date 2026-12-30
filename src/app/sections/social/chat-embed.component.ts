import {ChangeDetectionStrategy, Component, inject, input, signal} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {Bookmark, Layers, LucideAngularModule, Trophy} from 'lucide-angular';
import {Observable, catchError, distinctUntilChanged, map, of, startWith, switchMap} from 'rxjs';
import {CardgameApiService} from '../../games/cardgame/cardgame-api.service';
import {RematchComponent} from '../../games/cardgame/rematch.component';
import {LanguageNameService} from '../../services/language-name.service';
import {partOfSpeechLabel} from '../discover/entry-shape';
import {translationLine} from '../discover/translation-line';
import {Book, ratedLevel} from '../read/book.model';
import {displayChapterTitle} from '../read/book-chapter.model';
import {BookCoverComponent} from '../read/book-cover/book-cover.component';
import {ReadService} from '../read/read.service';
import {wordsAsLabel} from '../shared-link/count-words';
import {SharedWord} from '../shared-link/shared-link.model';
import {SharedLinkService} from '../shared-link/shared-link.service';
import {ChatEmbed} from './chat-embed';
import {scoreboard} from './chat-score';

interface Preview {
  title: string;
  detail?: string;
  label?: string;
  badge?: string;
  example?: string;
  passage?: {chapter: string; text: string};
  result?: {scores: ReturnType<typeof scoreboard>; seats: number};
  sample?: {entry: string; meaning: string}[];
  game?: {status: string; seats: boolean[]};
  book?: Book;
}

function meaning(word: SharedWord): string {
  return word.translations.length ? translationLine(word.translations) : word.selectedSense?.trim().replace(/^\d+:\s+/, '') ?? '';
}

@Component({
  selector: 'app-chat-embed',
  imports: [BookCoverComponent, LucideAngularModule, RematchComponent],
  host: {'[class.rich]': '!embed().picture'},
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let link = embed();
    @let preview = content();
    <div class="frame">
      <a [href]="link.url" target="_blank" rel="noopener noreferrer" (click)="$event.stopPropagation()">
        @if (link.picture && failedImage() !== link.picture) {
          <img class="picture" [src]="link.picture" [alt]="link.id" (error)="failedImage.set(link.picture)" />
        }
        @if (preview?.passage; as passage) {
          <span class="quotation"><span dir="auto">{{ passage.text }}</span></span>
        }
        <span class="body" [class.source]="preview?.passage">
          @if (preview?.book; as book) {
            <span class="cover" aria-hidden="true">
              <app-book-cover [title]="book.title" [author]="book.author" [workSlug]="book.workSlug" [coverUrl]="book.coverUrl" />
            </span>
          } @else if (preview?.game || preview?.result) {
            <span class="playing-card" aria-hidden="true">
              @if (preview?.result) {
                <span class="podium">
                  <lucide-icon [img]="trophy" [size]="24" [strokeWidth]="1.6" />
                  <span class="steps"><span></span><span></span><span></span></span>
                </span>
              } @else {
                <img src="assets/img/cardgame/seven_part_trilogy.webp" alt="" />
              }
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
              @if (preview.passage; as passage) { <span class="chapter" dir="auto">{{ passage.chapter }}</span> }
              @if (preview.detail) { <span class="detail" dir="auto">{{ preview.detail }}</span> }
            }
          </span>
          @if (!preview?.label) { <span class="arrow" aria-hidden="true">↗</span> }
        </span>
        @if (!preview?.passage && preview?.book?.hook; as hook) { <span class="hook" dir="auto">{{ hook }}</span> }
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
        @if (preview?.result; as result) {
          <span class="sample scores">
            @for (score of result.scores; track $index) {
              <span class="word-pair" [class.winner]="score.winner">
                @if (score.winner) {
                  <lucide-icon [img]="trophy" [size]="16" aria-hidden="true" />
                  <span class="visually-hidden" i18n>Winner</span>
                }
                <bdi>{{ score.name }}</bdi>
                @if (score.level !== undefined) { <span class="score" i18n>Level {{ score.level }}</span> }
              </span>
            }
          </span>
        }
      </a>
      @if (allowRematch() && preview?.result; as result) {
        <app-rematch [seats]="result.seats" />
      }
    </div>
  `,
  styleUrl: './chat-embed.component.less',
})
export class ChatEmbedComponent {
  readonly allowRematch = input(false);
  protected readonly trophy = Trophy;
  readonly embed = input.required<ChatEmbed>();
  private readonly languages = inject(LanguageNameService);
  protected readonly icons = {card: Bookmark, deck: Layers};
  private readonly shares = inject(SharedLinkService);
  private readonly books = inject(ReadService);
  private readonly games = inject(CardgameApiService);
  protected readonly failedImage = signal('');
  protected readonly labels = {
    quiz: $localize`Quick quiz`, passage: $localize`Book passage`, result: $localize`Game results`,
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

  private preview(link: ChatEmbed): Observable<Preview> {
    const {kind, id} = link;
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
      case 'passage':
        return this.books.getPublicPassage(id, link.chapter, link.text).pipe(map(({book, chapter, text}) => ({
          title: book.title, detail: book.author, book, label: this.labels.passage, passage: {chapter: displayChapterTitle(chapter), text},
        })));
      case 'book':
        return this.books.getPublicBook(id).pipe(map(book => ({
          title: book.title, detail: book.author, book,
          label: this.languages.getLanguageName(book.language), badge: ratedLevel(book) ?? undefined,
        })));
      case 'result':
      case 'game':
        return this.games.room(id).pipe(map(room => {
          const title = $localize`Forbidden Library`;
          if (room.status === 'FINISHED' && room.result) {
            return {
              title, label: this.labels.result,
              detail: room.result.winners.length ? undefined : $localize`Stopped with no winner`,
              result: {scores: scoreboard(room.players, room.result), seats: room.seats},
            };
          }
          return {
            title, label: this.labels.game,
            game: {
              status: room.status === 'FINISHED' ? $localize`Game over` :
                room.status === 'ACTIVE' ? $localize`In progress` :
                  $localize`${room.players.length} of ${room.seats} seats taken`,
              seats: room.status === 'LOBBY' ? Array.from({length: room.seats}, (_, i) => i < room.players.length) : [],
            },
          };
        }));
      default:
        return of({title: id});
    }
  }
}
