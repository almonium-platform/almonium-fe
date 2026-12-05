import {TestBed, fakeAsync, tick} from '@angular/core/testing';
import {Decision, GameEvent, GameView, Room} from './cardgame.models';
import {
  CARDGAME_SOCKET_FACTORY, CardgameSocket, CardgameSocketService, RECONNECT_DELAYS_MS, cardgameSocketUrl,
} from './cardgame-socket.service';

class FakeSocket implements CardgameSocket {
  readyState = 0;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  sent: Record<string, unknown>[] = [];
  closed = false;

  constructor(readonly url: string) {}

  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }

  close(): void {
    this.closed = true;
    this.readyState = 3;
  }

  accept(): void {
    this.readyState = 1;
    this.onopen?.(new Event('open'));
  }

  serve(frame: unknown): void {
    this.onmessage?.(new MessageEvent('message', {data: JSON.stringify(frame)}));
  }

  drop(): void {
    this.readyState = 3;
    this.onclose?.(new CloseEvent('close'));
  }
}

const GAME = '0198f1c2-0000-7000-8000-000000000001';
const VIEW = {players: []} as unknown as GameView;
const DECISION: Decision = {id: 412, kind: 'FIGHT_ACTION', legalActions: [{type: 'pass'}], context: {}};

function update(seq: number, decision: Decision | null = DECISION, events: GameEvent[] = []): unknown {
  return {type: 'update', gameId: GAME, seq, events, view: VIEW, decision, waitingFor: 0, interrupts: []};
}

describe('CardgameSocketService', () => {
  let sockets: FakeSocket[];
  let service: CardgameSocketService;

  beforeEach(() => {
    sockets = [];
    TestBed.configureTestingModule({
      providers: [
        CardgameSocketService,
        {
          provide: CARDGAME_SOCKET_FACTORY,
          useValue: (url: string) => {
            const socket = new FakeSocket(url);
            sockets.push(socket);
            return socket;
          },
        },
      ],
    });
    service = TestBed.inject(CardgameSocketService);
  });

  afterEach(() => TestBed.resetTestingModule());

  it('swaps the scheme of the API address', () => {
    expect(cardgameSocketUrl('http://localhost:9998')).toBe('ws://localhost:9998/v1/cardgame/ws');
    expect(cardgameSocketUrl('https://api.almonium.com')).toBe('wss://api.almonium.com/v1/cardgame/ws');
  });

  it('sends sync with seq 0 once the socket opens', () => {
    service.connect(GAME);
    expect(sockets.length).toBe(1);
    expect(sockets[0].url).toMatch(/^ws.*\/v1\/cardgame\/ws$/);
    expect(sockets[0].sent).toEqual([]);
    expect(service.connected()).toBeFalse();

    sockets[0].accept();

    expect(service.connected()).toBeTrue();
    expect(sockets[0].sent).toEqual([{type: 'sync', gameId: GAME, lastSeq: 0}]);
  });

  it('keeps the room and the latest update', () => {
    service.connect(GAME);
    sockets[0].accept();
    const room = {id: GAME, status: 'ACTIVE', players: []} as unknown as Room;

    sockets[0].serve({type: 'room', room});
    sockets[0].serve(update(7));

    expect(service.room()).toEqual(room);
    expect(service.update()?.seq).toBe(7);
    expect(service.update()?.decision?.id).toBe(412);
  });

  it('ignores frames for another room and frames that are not JSON', () => {
    service.connect(GAME);
    sockets[0].accept();

    sockets[0].serve({type: 'room', room: {id: 'other', status: 'LOBBY', players: []}});
    sockets[0].serve({...(update(3) as object), gameId: 'other'});
    sockets[0].onmessage?.(new MessageEvent('message', {data: 'not json'}));

    expect(service.room()).toBeNull();
    expect(service.update()).toBeNull();
  });

  it('reconnects after a drop and sends sync with the last seq seen', fakeAsync(() => {
    service.connect(GAME);
    sockets[0].accept();
    sockets[0].serve(update(1290));

    sockets[0].drop();
    expect(service.connected()).toBeFalse();
    tick(RECONNECT_DELAYS_MS[0] - 1);
    expect(sockets.length).toBe(1);
    tick(1);
    expect(sockets.length).toBe(2);

    sockets[1].accept();
    expect(sockets[1].sent).toEqual([{type: 'sync', gameId: GAME, lastSeq: 1290}]);
    expect(service.connected()).toBeTrue();
  }));

  it('backs off 1s, 2s, 4s, 8s and then every 10s while the server stays away', fakeAsync(() => {
    service.connect(GAME);
    sockets[0].drop();
    const waits = [1000, 2000, 4000, 8000, 10000, 10000];
    waits.forEach((wait, index) => {
      tick(wait - 1);
      expect(sockets.length).toBe(index + 1);
      tick(1);
      expect(sockets.length).toBe(index + 2);
      sockets[index + 1].drop();
    });
    TestBed.resetTestingModule();
    tick(20000);
  }));

  it('starts the backoff again once the server has spoken', fakeAsync(() => {
    service.connect(GAME);
    sockets[0].drop();
    tick(1000);
    sockets[1].drop();
    tick(2000);
    sockets[2].accept();
    sockets[2].serve(update(1));
    sockets[2].drop();
    tick(999);
    expect(sockets.length).toBe(3);
    tick(1);
    expect(sockets.length).toBe(4);
    TestBed.resetTestingModule();
  }));

  it('stops reconnecting when destroyed', fakeAsync(() => {
    service.connect(GAME);
    sockets[0].accept();
    sockets[0].drop();
    TestBed.resetTestingModule();
    tick(60000);
    expect(sockets.length).toBe(1);
  }));

  it('closes the socket when destroyed', () => {
    service.connect(GAME);
    sockets[0].accept();
    TestBed.resetTestingModule();
    expect(sockets[0].closed).toBeTrue();
  });

  it('sends an action with the current decision id', () => {
    service.connect(GAME);
    sockets[0].accept();
    sockets[0].serve(update(5));

    expect(service.sendAction({type: 'pass'})).toBeTrue();

    expect(sockets[0].sent[1]).toEqual({type: 'action', gameId: GAME, decisionId: 412, action: {type: 'pass'}});
    expect(service.awaitingAnswer()).toBeTrue();
  });

  it('does not send an action when there is no decision to answer', () => {
    service.connect(GAME);
    sockets[0].accept();
    expect(service.sendAction({type: 'pass'})).toBeFalse();
    sockets[0].serve(update(5, null));
    expect(service.sendAction({type: 'pass'})).toBeFalse();
    expect(sockets[0].sent.length).toBe(1);
  });

  it('ignores a second send until the next update arrives', () => {
    service.connect(GAME);
    sockets[0].accept();
    sockets[0].serve(update(5));

    expect(service.sendAction({type: 'pass'})).toBeTrue();
    expect(service.sendAction({type: 'pass'})).toBeFalse();
    expect(service.sendInterrupt({type: 'play_card', card: 12})).toBeFalse();
    expect(sockets[0].sent.length).toBe(2);

    sockets[0].serve(update(6, {...DECISION, id: 413}));
    expect(service.awaitingAnswer()).toBeFalse();
    expect(service.sendAction({type: 'pass'})).toBeTrue();
    expect(sockets[0].sent[2]).toEqual({type: 'action', gameId: GAME, decisionId: 413, action: {type: 'pass'}});
  });

  it('sends an interrupt with the current seq', () => {
    service.connect(GAME);
    sockets[0].accept();
    sockets[0].serve(update(1290, null));
    const action = {type: 'play_card' as const, card: 12, targets: {seat: 2}};

    expect(service.sendInterrupt(action)).toBeTrue();

    expect(sockets[0].sent[1]).toEqual({type: 'interrupt', gameId: GAME, seq: 1290, action});
    expect(service.sendInterrupt(action)).toBeFalse();
  });

  it('keeps a rejection, lets the player send again, and clears it on the next send', () => {
    service.connect(GAME);
    sockets[0].accept();
    sockets[0].serve(update(5));
    service.sendAction({type: 'pass'});

    sockets[0].serve({type: 'rejected', gameId: GAME, reason: 'illegal_action', currentDecisionId: 412});

    expect(service.lastRejection()?.reason).toBe('illegal_action');
    expect(service.awaitingAnswer()).toBeFalse();
    expect(sockets[0].sent.length).toBe(2);

    expect(service.sendAction({type: 'pass'})).toBeTrue();
    expect(service.lastRejection()).toBeNull();
  });

  it('asks for the table again after a stale decision', () => {
    service.connect(GAME);
    sockets[0].accept();
    sockets[0].serve(update(5));
    service.sendAction({type: 'pass'});

    sockets[0].serve({type: 'rejected', gameId: GAME, reason: 'stale_decision', currentDecisionId: 413});

    expect(sockets[0].sent[2]).toEqual({type: 'sync', gameId: GAME, lastSeq: 5});
  });

  it('asks for the table again after a server error', () => {
    service.connect(GAME);
    sockets[0].accept();
    sockets[0].serve(update(5));
    service.sendAction({type: 'pass'});

    sockets[0].serve({type: 'rejected', gameId: GAME, reason: 'server_error'});

    expect(service.lastRejection()?.reason).toBe('server_error');
    expect(service.awaitingAnswer()).toBeFalse();
    expect(sockets[0].sent[2]).toEqual({type: 'sync', gameId: GAME, lastSeq: 5});
  });

  it('lets the player send again after the line dropped mid-answer', fakeAsync(() => {
    service.connect(GAME);
    sockets[0].accept();
    sockets[0].serve(update(5));
    service.sendAction({type: 'pass'});

    sockets[0].drop();
    expect(service.awaitingAnswer()).toBeFalse();
    expect(service.sendAction({type: 'pass'})).toBeFalse();

    tick(1000);
    sockets[1].accept();
    sockets[1].serve(update(5));
    expect(service.sendAction({type: 'pass'})).toBeTrue();
    TestBed.resetTestingModule();
  }));

  it('appends the events of each new update and not those of a repeated one', () => {
    service.connect(GAME);
    sockets[0].accept();
    sockets[0].serve(update(1, null, [{type: 'game_started'}, {type: 'turn_started', seat: 0}]));
    sockets[0].serve(update(2, null, [{type: 'die_rolled', seat: 0, roll: 5}]));
    sockets[0].serve(update(2, null, [{type: 'die_rolled', seat: 0, roll: 5}]));

    expect(service.events().map(line => line.event.type)).toEqual(['game_started', 'turn_started', 'die_rolled']);
    expect(service.events().map(line => line.id)).toEqual([1, 2, 3]);
    expect(service.events()[2].seq).toBe(2);
  });

  it('drops an update older than the one on screen', () => {
    service.connect(GAME);
    sockets[0].accept();
    sockets[0].serve(update(9));
    sockets[0].serve(update(8, null, [{type: 'turn_started', seat: 1}]));

    expect(service.update()?.seq).toBe(9);
    expect(service.events()).toEqual([]);
  });

  it('keeps the last two hundred events', () => {
    service.connect(GAME);
    sockets[0].accept();
    for (let seq = 1; seq <= 5; seq++) {
      sockets[0].serve(update(seq, null, Array.from({length: 50}, () => ({type: 'gear_changed', seat: 0}))));
    }
    expect(service.events().length).toBe(200);
    expect(service.events()[0].id).toBe(51);
    expect(service.events()[199].id).toBe(250);
  });
});
