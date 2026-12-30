import {
  AfterViewInit,
  Component,
  DestroyRef,
  OnDestroy,
  TemplateRef,
  ViewChild,
  inject,
  ChangeDetectionStrategy
} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {combineLatest} from 'rxjs';
import {distinctUntilChanged, filter} from 'rxjs/operators';
import {ChannelService, ChatClientService, CustomTemplatesService, MessageTextContext} from 'stream-chat-angular';
import {LanguageCode} from '../../../models/language.enum';
import {WordCardComponent} from '../../read/word-card/word-card.component';
import {UserInfoService} from '../../../services/user-info.service';
import {SocialChannelFacade} from '../social-channel.facade';
import {AlmoChatCoordinator} from './almo-chat.coordinator';
import {AlmoOpener} from './almo-chat.model';
import {AlmoMemoryComponent} from './almo-memory.component';
import {AlmoMessageTextComponent} from './almo-message-text.component';
import {AlmoSegment, segmentAlmoText} from './almo-text-segments';

/**
 * 11: Almo's presence in the thread. Sits between the message list and the composer, and does
 * two things: hands the message list the text renderer that knows his marks, and shows the opener
 * chips above an empty composer in his channel. It also starts the coordinator once the chat client
 * and the account are both known, so the social page itself has nothing to know about him.
 */
@Component({
  selector: 'app-almo-chat',
  standalone: true,
  imports: [AlmoMemoryComponent, AlmoMessageTextComponent, WordCardComponent],
  template: `
    <ng-template #almoMessageText let-message="message" let-isQuoted="isQuoted" let-shouldTranslate="shouldTranslate">
      <app-almo-message-text [message]="message" [isQuoted]="isQuoted" [shouldTranslate]="shouldTranslate"
                             (wordPicked)="openWord($event, sheet)" />
    </ng-template>

    <dialog #sheet [attr.closedby]="'any'" aria-label="Word meaning" i18n-aria-label (close)="selected = undefined">
      @defer (when selected) {
        @if (selected; as word) {
          <app-word-card [entry]="word.entry" [wordStart]="word.wordStart" [context]="word.context"
                         [language]="word.language" [translationLanguage]="word.translation"
                         [encounterSource]="'ALMO'" (closed)="sheet.close()" />
        }
      }
    </dialog>

    @if (coordinator.activeChat(); as chat) {
      @if (coordinator.memoryEditor(); as editor) {
        <app-almo-memory [chat]="chat" [suggestion]="editor.suggestion" (dismiss)="coordinator.memoryEditor.set(null)" />
      }
      @if (coordinator.memorySuggestion(); as note) {
        <div class="memory-offer" role="status">
          <span i18n>Remember “{{ note.text }}”?</span>
          <button type="button" class="almo-opener" (click)="coordinator.openMemory(note)" i18n>Review</button>
          <button type="button" class="almo-opener" (click)="coordinator.memorySuggestion.set(null)" i18n>Dismiss</button>
        </div>
      }
      @let reply = coordinator.replyState();
      @if (coordinator.paused(); as allowance) {
        <div class="almo-limit" role="status">
          <span i18n>You’ve reached your limit of {{ allowance.dailyLimit }} Almo replies in 24 hours.</span>
          <strong i18n>Chat again on <time [attr.datetime]="allowance.nextReplyAt">{{ localTime(allowance.nextReplyAt) }}</time>.</strong>
        </div>
      } @else if (reply === 'waiting' || reply === 'failed' || reply === 'unanswered') {
        <div class="almo-reply" role="status">
          @if (reply === 'waiting') {
            @if (coordinator.preview(); as text) {
              <div class="almo-preview" dir="auto" [attr.lang]="chat.language">{{ text }}</div>
            } @else {
              <span i18n>Almo is replying…</span>
            }
          } @else {
            @if (reply === 'failed') {
              <span i18n>Almo couldn’t reply.</span>
            }
            <button type="button" class="almo-opener" (click)="coordinator.retryReply()" i18n>Ask Almo to reply</button>
          }
        </div>
      }
      <!-- Written in the target language at the learner's level, and sent as written. -->
      @if (!coordinator.paused() && coordinator.offerStarters() && coordinator.composerEmpty() && chat.openers.length) {
        <div class="almo-openers" role="group" aria-label="Ways to start" i18n-aria-label>
          @for (opener of chat.openers; track opener.text) {
            <button type="button" class="almo-opener" (click)="send(opener.text)">
              @for (segment of segmentsOf(opener); track $index) {
                @if (segment.kind === 'plain') {
                  {{ segment.text }}
                } @else {
                  <span class="almo-word">{{ segment.text }}</span>
                }
              }
            </button>
          }
        </div>
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './almo-chat.component.less',
})
export class AlmoChatComponent implements AfterViewInit, OnDestroy {
  protected readonly coordinator = inject(AlmoChatCoordinator);
  private readonly channelService = inject(ChannelService);
  private readonly chatService = inject(ChatClientService);
  private readonly userInfoService = inject(UserInfoService);
  private readonly channels = inject(SocialChannelFacade);
  private readonly customTemplates = inject(CustomTemplatesService);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild('almoMessageText', {static: true}) private messageText!: TemplateRef<MessageTextContext>;

  constructor() {
    combineLatest([
      this.userInfoService.userInfo$.pipe(filter(info => !!info)),
      // The connected user, which is what says the client can be asked to query and pin.
      this.chatService.user$.pipe(filter(user => !!user)),
    ])
      .pipe(
        distinctUntilChanged(([a, chatA], [b, chatB]) => a.id === b.id && a.premium === b.premium && chatA.id === chatB.id),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([info]) => this.coordinator.start(info.id, () => this.channels.reload(false)));
  }

  ngAfterViewInit(): void {
    this.customTemplates.messageTextTemplate$.next(this.messageText);
  }

  ngOnDestroy(): void {
    if (this.customTemplates.messageTextTemplate$.getValue() === this.messageText) {
      this.customTemplates.messageTextTemplate$.next(undefined);
    }
  }

  protected selected?: {entry: string; context: string; wordStart?: number; language: LanguageCode; translation: LanguageCode};

  protected openWord(word: {entry: string; context: string; wordStart?: number}, sheet: HTMLDialogElement): void {
    const language = this.coordinator.activeChat()?.language as LanguageCode | undefined;
    if (!language) return;
    const translation = this.userInfoService.currentUserInfo?.fluentLangs.find(code => code !== language)
      ?? (language === LanguageCode.EN ? LanguageCode.UK : LanguageCode.EN);
    this.selected = {...word, language, translation};
    sheet.showModal();
  }

  protected localTime(instant: string | null): string {
    return instant ? new Date(instant).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'medium'}) : '';
  }

  protected segmentsOf(opener: AlmoOpener): AlmoSegment[] {
    return segmentAlmoText(opener.text, opener.word ? [opener.word] : [], []);
  }

  protected send(text: string): void {
    void this.channelService.sendMessage(text);
  }
}
