import {ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {Router} from '@angular/router';
import {CardgameApiService} from './cardgame-api.service';

@Component({
  selector: 'app-rematch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" [disabled]="busy()" (click)="start($event)">
      @if (busy()) { <span i18n>Creating table…</span> } @else { <span i18n>Rematch</span> }
    </button>
    @if (failed()) { <small role="alert" i18n>Could not create a table. Try again.</small> }
  `,
  styles: [`
    :host { display: grid; gap: .35rem; }
    button {
      padding: .55rem 1.15rem;
      min-height: 2.75rem;
      border: none;
      border-radius: 999px;
      font: 500 .875rem/1.35 var(--font-family-ui);
      cursor: pointer;
      background: var(--action-color);
      color: var(--on-brand-color);
    }
    button:hover { background: var(--action-hover); }
    small { color: var(--text-color); }
  `],
})
export class RematchComponent {
  readonly seats = input.required<number>();
  private readonly api = inject(CardgameApiService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  protected start(event: Event): void {
    event.stopPropagation();
    if (this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    this.api.createRoom(this.seats()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: room => {
        this.busy.set(false);
        void this.router.navigate(['/play/cardgame', room.id]);
      },
      error: () => {
        this.busy.set(false);
        this.failed.set(true);
      },
    });
  }
}
