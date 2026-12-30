import {ChatShareService} from '../../sections/social/share/chat-share.service';
import {EmblemComponent} from '../../shared/emblem/emblem.component';
import {LoadingIndicatorComponent} from '../../shared/loading-indicator/loading-indicator.component';
import {HttpErrorResponse} from '@angular/common/http';
import {ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {ActivatedRoute, RouterLink} from '@angular/router';
import {Observable, catchError, of} from 'rxjs';
import {AvatarComponent} from '../../shared/avatar/avatar.component';
import {CardgameApiService} from './cardgame-api.service';
import {AutopilotChange, CardgameTableComponent} from './cardgame-table.component';
import {CardIndex, GameAction, Room, RoomPlayer} from './cardgame.models';
import {describeResult} from './cardgame-rules';
import {RematchComponent} from './rematch.component';
import {CardgameSocketService} from './cardgame-socket.service';

interface LobbySeat {
  seat: number;
  player: RoomPlayer | null;
  host: boolean;
  you: boolean;
}

type Busy = 'join' | 'bot' | 'start' | 'leave' | 'seat' | 'autopilot' | null;

/**
 * /play/cardgame/:id: one room. Before the start it is the seats and who sits in them; once the host starts the
 * game it is the table; when the game is over it says who won. The socket carries all three.
 */
@Component({
  selector: 'app-cardgame-room',
  imports: [EmblemComponent, LoadingIndicatorComponent, RouterLink, AvatarComponent, CardgameTableComponent, RematchComponent],
  providers: [CardgameSocketService],
  templateUrl: './cardgame-room.component.html',
  styleUrl: './cardgame-room.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CardgameRoomComponent {
  protected readonly chatShare = inject(ChatShareService);
  private readonly api = inject(CardgameApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly socket = inject(CardgameSocketService);

  private readonly roomId = signal('');
  /** The room as the REST calls last returned it; the socket's copy, once there is one, is newer. */
  private readonly fetched = signal<Room | null>(null);
  protected readonly missing = signal(false);
  protected readonly cards = signal<CardIndex | null>(null);
  protected readonly cardsFailed = signal(false);
  protected readonly busy = signal<Busy>(null);
  protected readonly error = signal('');
  protected readonly copied = signal(false);
  /** True once the viewer has left the room, so the page stops offering them its controls. */
  protected readonly left = signal(false);

  protected readonly room = computed(() => this.socket.room() ?? this.fetched());
  protected readonly update = computed(() => this.socket.update());
  protected readonly seated = computed(() => this.room()?.youSeat !== null && this.room()?.youSeat !== undefined);
  protected readonly isHost = computed(() => this.seated() && this.room()?.youSeat === this.room()?.hostSeat);
  protected readonly emptySeats = computed(() => {
    const room = this.room();
    return room ? Math.max(0, room.seats - room.players.length) : 0;
  });
  protected readonly canJoin = computed(() => this.room()?.status === 'LOBBY' && !this.seated() && this.emptySeats() > 0 && !this.left());
  protected readonly seats = computed<LobbySeat[]>(() => {
    const room = this.room();
    if (!room) return [];
    return Array.from({length: room.seats}, (_, seat) => ({
      seat,
      player: room.players.find(player => player.seat === seat) ?? null,
      host: seat === room.hostSeat,
      you: seat === room.youSeat,
    }));
  });
  /** What the host still has to do before the start button wakes up. */
  protected readonly startNote = computed(() => {
    const empty = this.emptySeats();
    if (empty === 0) return '';
    return empty === 1
      ? $localize`One seat is still empty. Invite a player or add a bot.`
      : $localize`${empty}:count: seats are still empty. Invite players or add bots.`;
  });
  protected readonly result = computed(() => this.room()?.result ?? this.update()?.view.result ?? null);
  protected readonly resultText = computed(() => {
    const result = this.result();
    return result ? describeResult(result, this.room()) : '';
  });
  protected readonly invitePath = computed(() => `/play/cardgame/${this.roomId()}`);
  protected readonly inviteLink = computed(() => window.location.origin + this.invitePath());

  constructor() {
    this.api.cards().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: cards => this.cards.set(cards),
      error: () => this.cardsFailed.set(true),
    });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => this.open(params.get('id') ?? ''));
    // The lobby's own answer and the socket's room frame say the same thing; whichever comes, the wait is over.
    effect(() => {
      if (this.socket.room()) this.missing.set(false);
    });
  }

  private open(id: string): void {
    this.roomId.set(id);
    this.fetched.set(null);
    this.missing.set(false);
    this.left.set(false);
    this.error.set('');
    this.socket.connect(id);
    this.api.room(id).pipe(
      catchError((failure: HttpErrorResponse) => {
        if (failure.status === 404 || failure.status === 400) this.missing.set(true);
        return of(null);
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(room => {
      if (room?.id === this.roomId()) this.fetched.set(room);
    });
  }

  protected join(): void {
    this.call('join', this.api.join(this.roomId()), () => this.socket.resync());
  }

  protected addBot(): void {
    this.call('bot', this.api.addBot(this.roomId()));
  }

  protected clearSeat(seat: number): void {
    this.call('seat', this.api.clearSeat(this.roomId(), seat));
  }

  protected start(): void {
    this.call('start', this.api.start(this.roomId()), () => this.socket.resync());
  }

  protected leave(): void {
    if (this.busy()) return;
    this.busy.set('leave');
    this.error.set('');
    this.api.leave(this.roomId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.busy.set(null);
        this.left.set(true);
      },
      error: (failure: HttpErrorResponse) => this.fail(failure),
    });
  }

  protected copyLink(): void {
    void navigator.clipboard?.writeText(this.inviteLink()).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2400);
    });
  }

  /** The room frame that follows over the socket is the truth; the reply only gets there first. */
  protected setAutopilot(change: AutopilotChange): void {
    this.call('autopilot', this.api.autopilot(this.roomId(), change.seat, change.on));
  }

  protected act(action: GameAction): void {
    this.socket.sendAction(action);
  }

  protected interrupt(action: GameAction): void {
    this.socket.sendInterrupt(action);
  }

  private call(what: Busy, request: Observable<Room>, then?: () => void): void {
    if (this.busy()) return;
    this.busy.set(what);
    this.error.set('');
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: room => {
        this.busy.set(null);
        this.fetched.set(room);
        // The socket's copy wins once it exists, so take the newer answer there as well.
        if (this.socket.room()) this.socket.room.set(room);
        then?.();
      },
      error: (failure: HttpErrorResponse) => this.fail(failure),
    });
  }

  private fail(failure: HttpErrorResponse): void {
    this.busy.set(null);
    switch (failure.status) {
      case 403:
        this.error.set($localize`Only the host can do that.`);
        break;
      case 404:
        this.error.set($localize`This table no longer exists.`);
        break;
      case 409:
        this.error.set($localize`The table changed before that reached it. Look again and retry.`);
        this.socket.resync();
        break;
      default:
        this.error.set($localize`That did not go through. Try again in a moment.`);
    }
  }
}
