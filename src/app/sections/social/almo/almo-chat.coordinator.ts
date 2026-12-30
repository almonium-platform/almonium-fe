import {DOCUMENT, Injectable, OnDestroy, computed, inject, signal} from '@angular/core';
import {Subscription, firstValueFrom, fromEvent} from 'rxjs';
import {filter} from 'rxjs/operators';
import {Channel, Event as StreamEvent} from 'stream-chat';
import {ChannelService, ChatClientService} from 'stream-chat-angular';
import {logger} from '../../../shared/logger';
import {AlmoAllowance, AlmoChat, AlmoNote} from './almo-chat.model';
import {AlmoChatService} from './almo-chat.service';
import {almoLanguageOf, isAlmoChannel, isAlmoCid, isAlmoUser} from './almo-channel';

const SESSION_BREAK_MS = 30 * 60 * 1000;

type ReplyState = 'waiting' | 'failed' | 'unanswered' | 'done';

/**
 * 11: what the chat list and the thread need to know about Almo, in one place for the life of the
 * Social page.
 *
 * Three things happen here and nowhere else. The server is asked for his channels - one per target
 * language, created on demand - and each is pinned so it sits above the human chats. The list's
 * ordering is taught that pinned rows stay on top when a message lands elsewhere. And every message
 * the learner sends in one of his channels is answered by asking the server for the reply, which
 * then arrives through Stream like any other message.
 */
@Injectable()
export class AlmoChatCoordinator implements OnDestroy {
  private readonly document = inject(DOCUMENT);
  private readonly api = inject(AlmoChatService);
  private readonly chatService = inject(ChatClientService);
  private readonly channelService = inject(ChannelService);

  /** Almo's channels by cid, as the server described them. */
  readonly chats = signal<ReadonlyMap<string, AlmoChat>>(new Map());
  /** The one the thread is showing, or null when the thread is anybody else's. */
  readonly activeChat = signal<AlmoChat | null>(null);
  /** Kept by the composer directive; the opener chips read it, since they only sit above an empty field. */
  readonly composerEmpty = signal(true);
  readonly offerStarters = signal(false);
  readonly memorySuggestion = signal<AlmoNote | null>(null);
  readonly memoryEditor = signal<{suggestion: AlmoNote | null} | null>(null);
  private readonly lastSuggestion = new Map<string, number>();
  private readonly draft = signal<{id: string; text: string} | null>(null);
  readonly preview = computed(() => {
    const draft = this.draft();
    return draft && draft.id === this.latest()?.id && this.replyState() === 'waiting' ? draft.text : null;
  });
  private latestRequest?: string;
  private openedAt = 0;

  openMemory(suggestion: AlmoNote | null = null): void {
    this.memoryEditor.set({suggestion});
    this.memorySuggestion.set(null);
  }

  private resetMemoryView(): void {
    this.draft.set(null);
    this.latestRequest = undefined;
    this.memoryEditor.set(null);
    this.memorySuggestion.set(null);
  }

  private readonly exhausted = signal<AlmoAllowance | null>(null);
  readonly paused = computed(() => this.activeChat() ? this.exhausted() : null);
  private resumeTimer?: ReturnType<typeof setTimeout>;
  private allowanceVersion = 0;

  private userId: string | null = null;
  private activeSubscription?: Subscription;
  private stopListening?: () => void;
  private readonly replies = signal(new Map<string, ReplyState>());
  private readonly latest = signal<{cid: string; id: string} | null>(null);
  readonly replyState = computed(() => {
    const latest = this.latest();
    if (!latest || latest.cid !== this.activeChat()?.cid || !this.chats().has(latest.cid)) return null;
    return this.replies().get(latest.id) ?? 'unanswered';
  });

  retryReply(): void {
    const latest = this.latest();
    const state = this.replyState();
    if (latest && (state === 'failed' || state === 'unanswered')) this.requestReply(latest.cid, latest.id, true);
  }

  /**
   * Called once the chat client is connected and the account is known. Listeners install once;
   * the channels are asked for on every start, so a plan that began since the last visit shows up.
   */
  start(userId: string, reload: () => void): void {
    if (this.userId !== userId) {
      this.stop();
      this.userId = userId;
      this.keepPinnedRowsFirst();
      this.followActiveChannel();
      this.answerOwnMessages(userId);
    }

    const version = this.allowanceVersion;
    this.api.ensureChats().subscribe({
      next: chats => {
        if (this.userId !== userId) return;
        if (version === this.allowanceVersion) this.setAllowance(chats[0]?.allowance);
        void this.adopt(chats, reload);
      },
      error: error => logger.error("Could not set up Almo's channels", error),
    });
  }

  private setAllowance(allowance?: AlmoAllowance): void {
    this.allowanceVersion++;
    clearTimeout(this.resumeTimer);
    const delay = allowance?.nextReplyAt ? Date.parse(allowance.nextReplyAt) - Date.now() : 0;
    if (!allowance || !(delay > 0)) {
      this.exhausted.set(null);
      return;
    }
    this.exhausted.set(allowance);
    this.resumeTimer = setTimeout(() => this.setAllowance(), delay);
  }

  // A different device may have spent the last reply or the learner may have upgraded.
  private refreshAllowance(): void {
    const version = this.allowanceVersion;
    this.api.allowance().subscribe({
      next: allowance => {
        if (version === this.allowanceVersion) this.setAllowance(allowance);
      },
      error: error => logger.error('Could not refresh Almo availability', error),
    });
  }

  ngOnDestroy(): void {
    this.stop();
  }

  private stop(): void {
    this.activeSubscription?.unsubscribe();
    this.stopListening?.();
    this.stopListening = undefined;
    this.channelService.customNewMessageHandler = undefined;
    this.userId = null;
    this.resetMemoryView();
    this.lastSuggestion.clear();
    this.setAllowance();
    this.replies.set(new Map());
    this.chats.set(new Map());
    this.latest.set(null);
  }

  /**
   * Pins whatever is not pinned yet, then reloads the list if it does not already show every
   * channel in its place. Steady state is no reload at all: the list the page opened with is right.
   */
  private async adopt(chats: AlmoChat[], reload: () => void): Promise<void> {
    this.chats.set(new Map(chats.map(chat => [chat.cid, chat])));
    this.refreshActiveChat(this.channelService.activeChannel ?? undefined);
    if (!chats.length) return;

    try {
      await firstValueFrom(this.channelService.channelQueryState$.pipe(filter(state => state?.state === 'success')));
      const listed = new Set(this.channelService.channels.map(channel => channel.cid));
      const cids = chats.map(chat => chat.cid);
      let changed = cids.some(cid => !listed.has(cid));

      const channels = await this.chatService.chatClient.queryChannels({cid: {$in: cids}}, undefined, {limit: cids.length});
      for (const channel of channels) {
        if (!channel.state.membership?.pinned_at) {
          await channel.pin();
          changed = true;
        }
      }

      if (changed) reload();
    } catch (error) {
      logger.error("Could not pin Almo's channels", error);
    }
  }

  /**
   * The SDK moves a channel to the top of the list when a message lands in it. A pinned row has
   * to stay above that, so the move happens within the row's own group instead.
   */
  private keepPinnedRowsFirst(): void {
    this.channelService.customNewMessageHandler = (_event, channel, setChannels) => {
      const isPinned = (candidate: Channel) => !!candidate.state.membership?.pinned_at;
      const rest = this.channelService.channels.filter(candidate => candidate.cid !== channel.cid);
      if (isPinned(channel)) {
        setChannels([channel, ...rest]);
        return;
      }
      setChannels([...rest.filter(isPinned), channel, ...rest.filter(candidate => !isPinned(candidate))]);
    };
  }

  private followActiveChannel(): void {
    this.activeSubscription = this.channelService.activeChannel$.subscribe(channel => this.refreshActiveChat(channel));
    this.activeSubscription.add(fromEvent(this.document, 'visibilitychange').subscribe(() => {
      if (this.document.visibilityState !== 'visible') return;
      this.openedAt = Date.now();
      if (this.activeChat()) this.refreshAllowance();
      this.updateStarters(this.channelService.activeChannel ?? undefined);
    }));
  }

  private refreshActiveChat(channel: Channel | undefined): void {
    if (channel?.cid !== this.activeChat()?.cid) {
      this.openedAt = Date.now();
      this.resetMemoryView();
    }
    this.updateStarters(channel);
    if (!channel || !isAlmoChannel(channel)) {
      this.activeChat.set(null);
      return;
    }
    // The server may not have answered yet; the id alone is enough to know whose thread this is.
    this.activeChat.set(
      this.chats().get(channel.cid) ?? {
        cid: channel.cid,
        language: almoLanguageOf(channel.id) ?? '',
        name: channel.data?.name ?? '',
        placeholder: '',
        openers: [],
      },
    );
  }

  /** Re-evaluate the break on entry or return. Never pop chips up while someone is reading.
   * Use the newest message even if the reader is paging back, and leave unanswered sends to retry.
   */
  private updateStarters(channel: Channel | undefined): void {
    if (!channel || !isAlmoChannel(channel)) {
      this.offerStarters.set(false);
      return;
    }
    const last = channel.state.latestMessages.at(-1);
    this.offerStarters.set(last
      ? isAlmoUser(last.user ?? undefined) && this.openedAt - last.created_at.getTime() >= SESSION_BREAK_MS
      : !channel.state.last_message_at);
  }

  /** A confirmed send and its socket echo can arrive in either order. History alone never buys a reply. */
  private answerOwnMessages(userId: string): void {
    const sending = new Set<string>();
    const messages = this.channelService.activeChannelMessages$.subscribe(list => {
      const channel = this.channelService.activeChannel;
      this.updateStarters(channel ?? undefined);
      const last = list.at(-1);
      if (!channel || !isAlmoChannel(channel) || !last || last.user?.id !== userId || !last.text?.trim()
        || last.deleted_at || last.status === 'failed' || (last.cid && last.cid !== channel.cid)
        || last.id !== channel.state.latestMessages.at(-1)?.id) {
        this.latest.set(null);
        return;
      }
      if (last.status === 'sending') {
        sending.add(last.id);
        this.latest.set(null);
        return;
      }
      this.latest.set({cid: channel.cid, id: last.id});
      if (sending.delete(last.id)) this.requestReply(channel.cid, last.id);
    });

    const handler = (event: StreamEvent) => {
      const message = event.message;
      const cid = event.cid ?? message?.cid;
      if (!message?.text?.trim() || (message.user?.id ?? event.user?.id) !== userId || !cid || !isAlmoCid(cid)) return;
      // All tabs receive the same echo. Only the tab with a local send asks for a reply.
      if (sending.delete(message.id)) this.requestReply(cid, message.id);
    };
    const listener = this.chatService.chatClient.on('message.new', handler);
    this.stopListening = () => {
      listener.unsubscribe();
      messages.unsubscribe();
    };
  }

  private requestReply(cid: string, id: string, retry = false): void {
    if (!retry && this.replies().has(id)) return;
    const language = this.chats().get(cid)?.language ?? almoLanguageOf(cid);
    if (!language) return;
    const userId = this.userId;
    const mark = (state: ReplyState) => {
      if (this.userId === userId) this.replies.update(previous => new Map(previous).set(id, state));
    };
    if (this.activeChat()?.cid === cid) {
      this.draft.set(null);
      this.latestRequest = id;
      this.memorySuggestion.set(null);
    }
    mark('waiting');
    this.api.requestReply(language, id, text => {
      if (this.userId === userId && this.latestRequest === id && this.activeChat()?.cid === cid) {
        this.draft.set({id, text});
      }
    }).subscribe({
      next: reply => {
        if (this.userId !== userId) return;
        if (reply.allowance?.nextReplyAt) this.setAllowance(reply.allowance);
        // Only the sending tab can offer a note. A late answer must never follow someone to another chat.
        if (reply.memorySuggestion && this.latestRequest === id && this.activeChat()?.cid === cid && !this.memoryEditor()
          && Date.now() - (this.lastSuggestion.get(cid) ?? 0) >= SESSION_BREAK_MS) {
          this.memorySuggestion.set(reply.memorySuggestion);
          this.lastSuggestion.set(cid, Date.now());
        }
        // A message sent from a stale tab remains retryable when a place opens.
        mark(reply.ceilingReached ? 'unanswered' : 'done');
      },
      error: error => {
        mark('failed');
        logger.error('Almo could not answer', error);
      },
    });
  }
}
