import {DestroyRef, Injectable, InjectionToken, inject, signal} from '@angular/core';
import {environment} from '../../../environments/environment';
import {ClientFrame, GameAction, GameEvent, RejectedFrame, Room, ServerFrame, UpdateFrame} from './cardgame.models';

/** The part of a `WebSocket` the service uses, so a test can hand it a fake. */
export interface CardgameSocket {
  readyState: number;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  send(data: string): void;
  close(): void;
}

/** Provided only by tests; without it the service opens a real `WebSocket`. */
export const CARDGAME_SOCKET_FACTORY = new InjectionToken<(url: string) => CardgameSocket>('CARDGAME_SOCKET_FACTORY');

/** One line of the log: an event and the update it came with. `id` rises by one per line. */
export interface LoggedEvent {
  id: number;
  seq: number;
  event: GameEvent;
}

/** Waits before each reconnect; the last one repeats. */
export const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 10000];
const LOG_LIMIT = 200;
const OPEN = 1;

export function cardgameSocketUrl(apiUrl: string): string {
  return `${apiUrl.replace(/^http/, 'ws')}/v1/cardgame/ws`;
}

/**
 * The table's socket. It subscribes to one room, keeps the latest `room` and `update` frames as signals, and comes
 * back by itself after a drop, asking again from the last `seq` it saw. Provided by the room component, so it lives
 * and dies with the page.
 */
@Injectable()
export class CardgameSocketService {
  private readonly createSocket = inject(CARDGAME_SOCKET_FACTORY, {optional: true}) ?? ((url: string): CardgameSocket => new WebSocket(url));

  readonly room = signal<Room | null>(null);
  readonly update = signal<UpdateFrame | null>(null);
  readonly connected = signal(false);
  readonly lastRejection = signal<RejectedFrame | null>(null);
  /** The events of every update seen, oldest first, cut to the last two hundred. */
  readonly events = signal<LoggedEvent[]>([]);
  /** True from sending an action until the server answers it with an update or a rejection. */
  readonly awaitingAnswer = signal(false);

  private gameId: string | null = null;
  private socket: CardgameSocket | null = null;
  private lastSeq = 0;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;
  private nextEventId = 1;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.destroy());
  }

  /** Opens the socket for a room. Calling it again for another room starts clean. */
  connect(gameId: string): void {
    if (this.destroyed) return;
    if (this.gameId !== gameId) {
      this.lastSeq = 0;
      this.room.set(null);
      this.update.set(null);
      this.events.set([]);
      this.lastRejection.set(null);
    }
    this.gameId = gameId;
    this.dropSocket();
    this.open();
  }

  /** Answers the pending decision. False when there is nothing to answer, the line is down, or an answer is on its way. */
  sendAction(action: GameAction): boolean {
    const decision = this.update()?.decision;
    if (!decision || !this.gameId || this.awaitingAnswer()) return false;
    if (!this.send({type: 'action', gameId: this.gameId, decisionId: decision.id, action})) return false;
    this.markSent();
    return true;
  }

  /** Plays a card out of turn, from the `interrupts` list of the current update. */
  sendInterrupt(action: GameAction): boolean {
    const update = this.update();
    if (!update || !this.gameId || this.awaitingAnswer()) return false;
    if (!this.send({type: 'interrupt', gameId: this.gameId, seq: update.seq, action})) return false;
    this.markSent();
    return true;
  }

  /** Asks the server for the room and the table as they stand now. */
  resync(): void {
    if (this.gameId) this.send({type: 'sync', gameId: this.gameId, lastSeq: this.lastSeq});
  }

  private markSent(): void {
    this.awaitingAnswer.set(true);
    this.lastRejection.set(null);
  }

  private open(): void {
    const socket = this.createSocket(cardgameSocketUrl(environment.apiUrl));
    this.socket = socket;
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.connected.set(true);
      this.resync();
    };
    socket.onmessage = event => {
      if (this.socket !== socket) return;
      this.attempt = 0;
      this.receive(event.data as unknown);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      this.connected.set(false);
      // The answer to anything sent on the old socket is lost; the sync after the reconnect brings the truth.
      this.awaitingAnswer.set(false);
      this.scheduleReconnect();
    };
    socket.onerror = () => {
      // A failed socket also closes; the close handler does the work.
    };
  }

  private scheduleReconnect(): void {
    if (this.destroyed || this.timer !== null) return;
    const delay = RECONNECT_DELAYS_MS[Math.min(this.attempt, RECONNECT_DELAYS_MS.length - 1)];
    this.attempt++;
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.destroyed) this.open();
    }, delay);
  }

  private receive(data: unknown): void {
    let frame: ServerFrame;
    try {
      frame = JSON.parse(String(data)) as ServerFrame;
    } catch {
      return;
    }
    if (!frame || typeof frame !== 'object') return;
    switch (frame.type) {
      case 'room':
        if (frame.room?.id === this.gameId) this.room.set(frame.room);
        break;
      case 'update':
        if (frame.gameId === this.gameId) this.receiveUpdate(frame);
        break;
      case 'rejected':
        if (frame.gameId !== this.gameId) break;
        this.awaitingAnswer.set(false);
        this.lastRejection.set(frame);
        // Somebody else's action got in first, or the server tripped: either way what is on screen may be old.
        if (frame.reason === 'stale_decision' || frame.reason === 'server_error') this.resync();
        break;
    }
  }

  private receiveUpdate(frame: UpdateFrame): void {
    this.awaitingAnswer.set(false);
    if (frame.seq < this.lastSeq) return;
    // The same seq comes again after a sync or a repeated action: the table is taken, its events are already logged.
    const isNew = frame.seq > this.lastSeq || this.update() === null;
    if (isNew && frame.events?.length) {
      const added = frame.events.map(event => ({id: this.nextEventId++, seq: frame.seq, event}));
      this.events.update(log => [...log, ...added].slice(-LOG_LIMIT));
    }
    this.lastSeq = frame.seq;
    this.update.set({...frame, events: frame.events ?? [], interrupts: frame.interrupts ?? []});
  }

  private send(frame: ClientFrame): boolean {
    if (this.socket?.readyState !== OPEN) return false;
    this.socket.send(JSON.stringify(frame));
    return true;
  }

  private dropSocket(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onopen = socket.onmessage = socket.onclose = socket.onerror = null;
      socket.close();
    }
    this.connected.set(false);
    this.awaitingAnswer.set(false);
  }

  private destroy(): void {
    this.destroyed = true;
    this.dropSocket();
  }
}
