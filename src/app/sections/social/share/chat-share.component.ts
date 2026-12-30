import {AfterViewInit, Component, ElementRef, computed, inject, input, output, signal, viewChild} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {Router} from '@angular/router';
import {firstValueFrom} from 'rxjs';
import {StreamChat} from 'stream-chat';
import {environment} from '../../../../environments/environment';
import {AnalyticsService} from '../../../services/analytics/analytics.service';
import {PrivateChatService} from '../../../services/private-chat.service';
import {UserInfoService} from '../../../services/user-info.service';
import {AvatarComponent} from '../../../shared/avatar/avatar.component';
import {SocialService} from '../social.service';
import {SharedLinkService} from '../../shared-link/shared-link.service';
import {ChatEmbed, QuizLink, QuizQuestion, quizLink} from '../chat-embed';
import {ChatQuizComponent} from '../chat-quiz.component';
import {ChatEmbedComponent} from '../chat-embed.component';
import {Recipient, recipients, recentChats, sendShare, shareText} from './chat-share';

@Component({
  selector: 'app-chat-share',
  imports: [FormsModule, AvatarComponent, ChatEmbedComponent, ChatQuizComponent],
  templateUrl: './chat-share.component.html',
  styleUrl: './chat-share.component.less',
})
export class ChatShareComponent implements AfterViewInit {
  readonly link = input.required<ChatEmbed>();
  readonly dismiss = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('sheet');
  private readonly user = inject(UserInfoService);
  private readonly shares = inject(SharedLinkService);
  protected readonly quiz = signal<{link: QuizLink; question: QuizQuestion} | null>(null);
  protected readonly preparing = signal(false);
  private readonly social = inject(SocialService);
  private readonly analytics = inject(AnalyticsService);
  private readonly chats = inject(PrivateChatService);
  private readonly router = inject(Router);
  private readonly client = StreamChat.getInstance(environment.streamChatApiKey);
  private readonly userId = this.user.currentUserInfo?.id;
  protected readonly loading = signal(true);
  protected readonly sending = signal(false);
  protected readonly notice = signal('');
  protected readonly sent = signal<Recipient[]>([]);
  protected readonly selected = signal<Recipient[]>([]);
  protected readonly query = signal('');
  protected readonly caption = signal('');
  protected readonly rows = signal<Recipient[]>([]);
  protected readonly visible = computed(() => {
    const term = this.query().trim().replace(/^@/, '').toLowerCase();
    return this.rows().filter(row => row.name.toLowerCase().includes(term));
  });
  protected readonly names = computed(() => this.selected().map(row => row.name).join(', '));
  protected readonly invite = computed(() => this.link().kind === 'game');
  protected readonly external = typeof navigator.share === 'function';

  ngAfterViewInit(): void {
    this.dialog().nativeElement.showModal();
    void this.load();
  }

  protected async load(): Promise<void> {
    this.loading.set(true);
    this.notice.set('');
    try {
      const id = this.userId;
      if (!id || !this.user.streamChatToken) throw new Error('Chat unavailable');
      if (!this.client.userID) await this.client.connectUser({id}, this.user.streamChatToken);
      if (id !== this.client.userID) throw new Error('Chat account changed');
      const [friends, recent] = await Promise.all([
        firstValueFrom(this.social.getFriends()), recentChats(this.client, id).catch(() => []),
      ]);
      this.rows.set(recipients(id, $localize`Saved Messages`, friends, recent, key => this.chats.channelId(key)));
    } catch {
      this.notice.set($localize`Could not load chats. Try again.`);
    } finally {
      this.loading.set(false);
    }
  }

  protected toggle(row: Recipient): void {
    if (this.sending()) return;
    this.notice.set('');
    this.selected.update(list => list.includes(row) ? list.filter(r => r !== row) : this.invite() ? [...list, row] : [row]);
  }

  protected async toggleQuiz(): Promise<void> {
    if (this.sending() || this.preparing()) return;
    this.notice.set('');
    if (this.quiz()) {
      this.quiz.set(null);
      return;
    }
    const link = quizLink(this.link());
    this.preparing.set(true);
    try {
      const question = await firstValueFrom(this.shares.quiz(link));
      if (question) this.quiz.set({link, question});
      else this.notice.set($localize`There aren’t enough choices for this card. Try another word.`);
    } catch {
      this.notice.set($localize`Could not load the quiz. Try again.`);
    } finally {
      this.preparing.set(false);
    }
  }

  protected async send(): Promise<void> {
    const selected = this.selected();
    if (this.preparing() || !selected.length || this.sending() || !this.userId) return;
    if (this.userId !== this.user.currentUserInfo?.id) {
      this.notice.set($localize`Your account changed. Reopen the share sheet.`);
      return;
    }
    if (/https?:\/\//i.test(this.caption())) {
      this.notice.set($localize`Remove the extra link to keep the preview.`);
      return;
    }
    this.sending.set(true);
    const link = this.quiz()?.link ?? this.link();
    const failed = await sendShare(this.client, this.userId, selected, shareText(this.caption(), link.url));
    this.sending.set(false);
    if (failed.length < selected.length) this.analytics.track('share_link_created', {kind: link.kind, method: 'chat'});
    if (failed.length) {
      this.query.set('');
      this.selected.set(failed);
      this.rows.update(rows => rows.filter(row => !selected.includes(row) || failed.includes(row)));
      this.notice.set($localize`Could not send to ${failed.map(row => row.name).join(', ')}. Retry the selected chats.`);
      return;
    }
    this.sent.set(selected);
  }

  protected openChat(row: Recipient): void {
    this.close();
    void this.router.navigate(['/social'], {queryParams: {chat: row.friend?.relationshipId ?? 'saved'}});
  }

  protected async shareOutside(copy: boolean): Promise<void> {
    try {
      if (copy) {
        await navigator.clipboard.writeText(this.link().url);
        this.notice.set($localize`Link copied`);
      } else {
        await navigator.share({url: this.link().url, text: this.caption().trim()});
      }
      this.analytics.track('share_link_created', {kind: this.link().kind, method: copy ? 'copied' : 'sent'});
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) this.notice.set($localize`Could not share the link.`);
    }
  }

  protected close(): void {
    if (this.sending()) return;
    this.dialog().nativeElement.close();
    this.dismiss.emit();
  }
}
