import {HttpClient} from '@angular/common/http';
import {Injectable, inject} from '@angular/core';
import {Observable, map, shareReplay} from 'rxjs';
import {AppConstants} from '../../app.constants';
import {expectArray, expectRecord, expectString} from '../../shared/runtime-validation';
import {CardData, CardDef, CardIndex, Room} from './cardgame.models';

/** The card game's REST calls: the card data, and the rooms a table is set up in before the socket takes over. */
@Injectable({providedIn: 'root'})
export class CardgameApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${AppConstants.API_URL}/cardgame`;
  private cards$: Observable<CardIndex> | null = null;

  /** The cards in play (the core set), keyed by definition id. Asked for once; a failed call is asked for again. */
  cards(): Observable<CardIndex> {
    this.cards$ ??= this.http.get<unknown>(`${this.base}/cards`, {withCredentials: true}).pipe(
      map(body => indexCards(body)),
      shareReplay({bufferSize: 1, refCount: false}),
    );
    return this.cards$;
  }

  /** The caller's rooms that are not finished, newest first. */
  rooms(): Observable<Room[]> {
    return this.http.get<unknown>(`${this.base}/rooms`, {withCredentials: true})
      .pipe(map(body => expectArray(body, 'rooms').map((room, index) => expectRoom(room, `rooms[${index}]`))));
  }

  createRoom(seats: number): Observable<Room> {
    return this.http.post<unknown>(`${this.base}/rooms`, {seats}, {withCredentials: true}).pipe(map(body => expectRoom(body, 'room')));
  }

  room(id: string): Observable<Room> {
    return this.http.get<unknown>(`${this.roomUrl(id)}`, {withCredentials: true}).pipe(map(body => expectRoom(body, 'room')));
  }

  join(id: string): Observable<Room> {
    return this.post(id, 'join');
  }

  leave(id: string): Observable<void> {
    return this.http.post<void>(`${this.roomUrl(id)}/leave`, null, {withCredentials: true});
  }

  addBot(id: string): Observable<Room> {
    return this.post(id, 'bots');
  }

  /** Host only, lobby only: empties a seat. */
  clearSeat(id: string, seat: number): Observable<Room> {
    return this.http.delete<unknown>(`${this.roomUrl(id)}/seats/${seat}`, {withCredentials: true}).pipe(map(body => expectRoom(body, 'room')));
  }

  /** While the game runs: lets a bot play a member's seat, or hands it back. The member themself or the host. */
  autopilot(id: string, seat: number, on: boolean): Observable<Room> {
    return this.http.post<unknown>(`${this.roomUrl(id)}/seats/${seat}/autopilot`, {on}, {withCredentials: true})
      .pipe(map(body => expectRoom(body, 'room')));
  }

  start(id: string): Observable<Room> {
    return this.post(id, 'start');
  }

  private post(id: string, call: string): Observable<Room> {
    return this.http.post<unknown>(`${this.roomUrl(id)}/${call}`, null, {withCredentials: true}).pipe(map(body => expectRoom(body, 'room')));
  }

  private roomUrl(id: string): string {
    return `${this.base}/rooms/${encodeURIComponent(id)}`;
  }
}

/** Checks the outline of a room and passes the rest through as the contract describes it. */
export function expectRoom(value: unknown, path: string): Room {
  const room = expectRecord(value, path);
  expectString(room['id'], `${path}.id`);
  expectString(room['status'], `${path}.status`);
  expectArray(room['players'], `${path}.players`);
  return room as unknown as Room;
}

/** Only cards of the core set are in play. */
export function indexCards(value: unknown): CardIndex {
  const data = expectRecord(value, 'cards') as unknown as CardData;
  const index = new Map<string, CardDef>();
  for (const card of expectArray(data.cards, 'cards.cards') as CardDef[]) {
    if (card.set === 'core') index.set(card.id, card);
  }
  return index;
}
