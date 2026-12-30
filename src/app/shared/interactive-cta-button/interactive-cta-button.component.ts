import {EmblemComponent} from '../emblem/emblem.component';
import { Component, EventEmitter, Input, OnDestroy, OnInit, Output } from '@angular/core';
import {Observable, Subject} from 'rxjs';
import {takeUntil} from 'rxjs/operators';

@Component({
  selector: 'app-interactive-cta-button',
  template: `
    <div class="interactive-cta-btn-container">
      <button
        class="cta-btn"
        [disabled]="disabled || isLoading"
        [attr.aria-busy]="isLoading"
        (click)="onClick()"
      >
        @if (isLoading) {
          <app-emblem class="loader" [mono]="true" size="1.35rem" [looped]="true" />
        }

        <!-- button text: hidden while loading -->
        <span
          class="btn-text"
          [style.color]="isLoading ? 'transparent' : null"
        >
          {{ text }}
        </span>
      </button>
    </div>
  `,
  styleUrls: ['./interactive-cta-button.component.less'],
  imports: [EmblemComponent],
})
export class InteractiveCtaButtonComponent implements OnInit, OnDestroy {
  @Input() text = 'Click Me';
  @Input() loading$?: Observable<boolean>;
  @Input() disabled = false;
  @Output() buttonClick = new EventEmitter<void>();
  isLoading = false;

  private readonly destroy$ = new Subject<void>();

  ngOnInit() {
    if (this.loading$) {
      this.loading$
        .pipe(takeUntil(this.destroy$))
        .subscribe((loading) => (this.isLoading = loading));
    }
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }

  onClick() {
    if (this.disabled || this.isLoading) {
      return;
    }
    this.buttonClick.emit();
  }
}
