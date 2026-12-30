import {LoadingIndicatorComponent} from '../../shared/loading-indicator/loading-indicator.component';
import {ChangeDetectionStrategy, Component, DestroyRef, inject, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {Router, RouterLink} from '@angular/router';
import {CardgameApiService} from './cardgame-api.service';
import {Room} from './cardgame.models';

const SEAT_CHOICES = [3, 4, 5, 6];

/** /play/cardgame: open a new table, or go back to one that is still running. */
@Component({
  selector: 'app-cardgame-lobby',
  imports: [LoadingIndicatorComponent, RouterLink],
  templateUrl: './cardgame-lobby.component.html',
  styleUrl: './cardgame-lobby.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CardgameLobbyComponent {
  private readonly api = inject(CardgameApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly seatChoices = SEAT_CHOICES;
  protected readonly seats = signal(4);
  protected readonly creating = signal(false);
  protected readonly createFailed = signal(false);
  /** Null while the list loads. */
  protected readonly rooms = signal<Room[] | null>(null);
  protected readonly roomsFailed = signal(false);

  constructor() {
    this.api.rooms().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: rooms => this.rooms.set(rooms),
      error: () => {
        this.rooms.set([]);
        this.roomsFailed.set(true);
      },
    });
  }

  protected create(): void {
    if (this.creating()) return;
    this.creating.set(true);
    this.createFailed.set(false);
    this.api.createRoom(this.seats()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: room => void this.router.navigate(['/play/cardgame', room.id]),
      error: () => {
        this.creating.set(false);
        this.createFailed.set(true);
      },
    });
  }

  protected roomLine(room: Room): string {
    const filled = room.players.length;
    const state = room.status === 'LOBBY' ? $localize`waiting for players` : $localize`in play`;
    return $localize`${room.seats}:seats: seats · ${filled}:filled: taken · ${state}:state:`;
  }

  protected roomNames(room: Room): string {
    return room.players.map(player => player.username).join(', ');
  }
}
