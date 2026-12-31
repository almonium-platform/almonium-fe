import {ChangeDetectionStrategy, Component, Input, OnChanges, OnDestroy, inject, output, signal} from '@angular/core';
import {QuizPlay, quizPlay} from '../quiz-play';
import {ChatClientService, StreamChatModule, StreamMessage} from 'stream-chat-angular';
import {environment} from '../../../../environments/environment';
import {ChatEmbed, chatEmbed} from '../chat-embed';
import {ChatQuizComponent} from '../chat-quiz.component';
import {ChatEmbedComponent} from '../chat-embed.component';
import {AlmoMessageMarks, almoMarksOf} from './almo-chat.model';
import {wordContext} from '../../read/word-card/word-context';
import {almoLanguageOf, isAlmoCid, isAlmoUser} from './almo-channel';
import {ReplyPart, replyParts, segmentAlmoText} from './almo-text-segments';

/**
 * 11: the text of a bubble, in Almo's channel only. Other bubbles use Stream text or an Almonium preview.
 *
 * Tap a word in a reply to open its Reader card. A dotted underline is a word from this learner's queue, on his lines
 * and theirs alike; plum medium weight is a confusion pair he names in one plain sentence. Holding
 * a bubble swaps its text for the translation while held and puts it back on release: no label,
 * no toggle, the same gesture family as the parallel reader.
 */
@Component({
  selector: 'app-almo-message-text',
  standalone: true,
  imports: [StreamChatModule, ChatEmbedComponent, ChatQuizComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (marks; as marks) {
      <p class="str-chat__message-text-value almo-text"
         [attr.data-testid]="'text'"
         [class.held]="held()"
         [class.holdable]="!!marks.translation"
         (pointerdown)="hold($event)"
         (pointerup)="release()"
         (pointercancel)="release()"
         (pointerleave)="release()"
         (contextmenu)="suppressWhileHolding($event)">
        @if (held() && marks.translation; as translation) {
          <span>{{ translation }}</span>
        } @else {
          @for (segment of segments; track $index) {
            @if (segment.start !== undefined) {
              <button type="button" class="lookup-word" aria-haspopup="dialog"
                      [class.almo-word]="segment.kind === 'word'" [class.almo-contrast]="segment.kind === 'contrast'"
                      (click)="lookUp($event, segment)">{{ segment.text }}</button>
            } @else {
              <span [class.almo-word]="segment.kind === 'word'" [class.almo-contrast]="segment.kind === 'contrast'">{{ segment.text }}</span>
            }
          }
        }
      </p>
    } @else if (embed; as link) {
      @if (caption) { <stream-message-text [message]="caption" /> }
      @if (link.kind === 'quiz') {
        <app-chat-quiz [link]="link" [play]="play" />
      } @else {
        <app-chat-embed [embed]="link" [allowRematch]="true" />
      }
    } @else {
      <stream-message-text [message]="message" [isQuoted]="isQuoted" [shouldTranslate]="shouldTranslate"></stream-message-text>
    }
  `,
  styles: [`
    .lookup-word {
      appearance: none;
      display: inline;
      padding: 0;
      margin: 0;
      border: 0;
      min-height: 0;
      vertical-align: baseline;
      white-space: inherit;
      overflow-wrap: anywhere;
      font: inherit;
      color: inherit;
      background: transparent;
      cursor: pointer;
      border-radius: .2em;
    }
    .lookup-word:hover, .lookup-word:focus-visible {
      background: var(--state-hover);
      color: var(--link-color);
    }
    .almo-text.holdable {
      -webkit-touch-callout: none;
      user-select: none;
    }
  `],
})
export class AlmoMessageTextComponent implements OnChanges, OnDestroy {
  /** How long a press has to last before it is a hold rather than a tap. */
  static readonly HOLD_MS = 350;

  @Input() message: StreamMessage | undefined | StreamMessage['quoted_message'];
  @Input() isQuoted = false;
  @Input() shouldTranslate = false;

  private readonly chat = inject(ChatClientService);
  protected play?: QuizPlay;
  protected embed: ChatEmbed | null = null;
  protected caption: typeof this.message;
  protected marks: AlmoMessageMarks | null = null;
  readonly wordPicked = output<{entry: string; context: string; wordStart?: number}>();
  protected segments: ReplyPart[] = [];
  private wasHeld = false;
  protected readonly held = signal(false);
  private holdTimer?: ReturnType<typeof setTimeout>;

  ngOnChanges(): void {
    this.release();
    const message = this.message;
    const text = message?.text ?? '';
    const failed = message && 'status' in message && message.status === 'failed';
    const almo = isAlmoCid(message?.cid);
    this.embed = !failed && !this.isQuoted && !this.shouldTranslate && !almo
      ? chatEmbed(text, environment.feUrl) : null;
    this.play = this.embed?.kind === 'quiz' ? quizPlay(this.embed, message, this.chat.chatClient) : undefined;
    this.caption = this.embed?.caption && message ? {...message, text: this.embed.caption} : undefined;
    // A quote is somebody else's rendering of the line; the marks belong to the bubble itself.
    if (!message || this.isQuoted || !text || !almo) {
      this.marks = null;
      this.segments = [];
      return;
    }
    this.marks = almoMarksOf(message) ?? {words: [], contrast: [], translation: null};
    const segments = segmentAlmoText(text, this.marks.words, this.marks.contrast);
    const language = almoLanguageOf(message.cid);
    this.segments = isAlmoUser(message.user ?? undefined) && language ? replyParts(segments, language) : segments;
  }

  ngOnDestroy(): void {
    clearTimeout(this.holdTimer);
  }

  protected lookUp(event: MouseEvent, part: ReplyPart): void {
    event.stopPropagation();
    if (part.start === undefined || (this.wasHeld && event.detail !== 0)) return;
    this.wordPicked.emit({entry: part.text, ...wordContext(this.message?.text ?? '', part.text, part.start)});
  }

  protected hold(event: PointerEvent): void {
    this.wasHeld = false;
    if (!this.marks?.translation || event.button !== 0) return;
    clearTimeout(this.holdTimer);
    const bubble = event.currentTarget as HTMLElement;
    this.holdTimer = setTimeout(() => {
      // A shorter translation may move the edge of the bubble past the pointer.
      // Capture only after the hold threshold so a tap still lands on the word.
      bubble.setPointerCapture(event.pointerId);
      this.wasHeld = true;
      this.held.set(true);
    }, AlmoMessageTextComponent.HOLD_MS);
  }

  protected release(): void {
    clearTimeout(this.holdTimer);
    this.holdTimer = undefined;
    this.held.set(false);
  }

  /** A long press on a phone also asks for the context menu; while it is a hold, it is not. */
  protected suppressWhileHolding(event: Event): void {
    if (this.held() || this.holdTimer) event.preventDefault();
  }
}
