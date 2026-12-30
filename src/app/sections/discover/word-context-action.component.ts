import {EmblemComponent} from '../../shared/emblem/emblem.component';
import {ChangeDetectionStrategy, Component, DestroyRef, OnChanges, inject, input, output, signal} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {Subscription, finalize} from 'rxjs';
import {RouterLink} from '@angular/router';
import {UserInfoService} from '../../services/user-info.service';
import {DiscoverService} from './discover.service';

/** Reader and Discover share an allowance. A confirmation belongs to just the current lookup. */
@Component({
  selector: 'app-word-context-action',
  imports: [EmblemComponent, RouterLink],
  host: {'[class.compact]': 'compact()'},
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (exhausted() || remaining() === 0) {
      <span i18n>You’ve used your free attempts. Find more meanings in context with Premium.</span>
      <a routerLink="/pricing" i18n>See Premium</a>
    } @else if (checking()) {
      <app-emblem role="status" size="1.25rem" [looped]="true" label="Checking free attempts" i18n-label />
    } @else {
      <button type="button" (click)="request()">
        @if (remaining()) { <span i18n>Use one free attempt ({{ remaining() }} left)</span> }
        @else if (secondary()) { <span i18n>Check meaning in context</span> }
        @else if (!user.currentUserInfo) { <span i18n>Sign in to find the meaning in context</span> }
        @else if (!compact()) { <span i18n>What does “{{ target().entry }}” mean here?</span> }
        @else if (senseCount() > 1) { <span i18n>Find the meaning in this sentence</span> }
        @else { <span i18n>Find meaning in context</span> }
      </button>
    }
    @if (failed()) { <span role="alert" i18n>Could not check your free attempts. Try again.</span> }
  `,
  styles: `
    :host { display: grid; justify-items: start; gap: .35rem; color: var(--subhead-color); font-size: .85rem; }
    a, button { color: var(--link-color); font: inherit; font-weight: 600; text-align: left; }
    button { background: transparent; padding: 0; border: 0; cursor: pointer; }
    :host:not(.compact) button { min-height: 44px; }
    button:hover { color: var(--brand-hover); }
    [role=alert] { color: var(--danger-text-color); }
  `,
})
export class WordContextActionComponent implements OnChanges {
  readonly target = input.required<{entry: string}>();
  readonly compact = input(false);
  readonly secondary = input(false);
  readonly senseCount = input(0);
  readonly exhausted = input(false);
  readonly signIn = output<void>();
  readonly resolve = output<void>();
  protected readonly user = inject(UserInfoService);
  private readonly discover = inject(DiscoverService);
  private readonly destroyRef = inject(DestroyRef);
  private allowance?: Subscription;
  protected readonly remaining = signal<number | undefined>(undefined);
  protected readonly checking = signal(false);
  protected readonly failed = signal(false);

  ngOnChanges(): void {
    this.allowance?.unsubscribe();
    this.remaining.set(undefined);
    this.failed.set(false);
  }

  protected request(): void {
    if (!this.user.currentUserInfo) return this.signIn.emit();
    if (this.user.currentUserInfo.premium || this.remaining()) return this.resolve.emit();
    this.checking.set(true);
    this.failed.set(false);
    this.allowance = this.discover.contextAllowance().pipe(
      takeUntilDestroyed(this.destroyRef), finalize(() => this.checking.set(false)),
    ).subscribe({
      next: allowance => {
        if (allowance.premium) this.resolve.emit();
        else this.remaining.set(allowance.remaining);
      },
      error: () => this.failed.set(true),
    });
  }
}
