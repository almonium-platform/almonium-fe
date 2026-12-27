import {Component, EventEmitter, HostListener, Input, Output, ChangeDetectionStrategy} from '@angular/core';
import {NgClass} from "@angular/common";
import {DismissButtonComponent} from "../elements/dismiss-button/dismiss-button.component";

@Component({
  selector: 'app-action-modal',
  imports: [
    DismissButtonComponent,
    NgClass
  ],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    @if (isVisible) {
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[rgba(44,37,48,0.75)]" (pointerdown)="onBackdropPointerDown($event)">
        <div class="action-modal motion-preset-slide-up-sm">
          <app-dismiss-button (closed)="onClose()"></app-dismiss-button>
          <h2>
            @if (titleIcon) {
              <i [ngClass]="titleIcon" aria-hidden="true"></i>
            }
            {{ title }}
          </h2>
          <p [innerHTML]="message"></p>
          <div class="actions">
            <button i18n type="button" (click)="onClose()" class="close">Close
            </button>
            @if (secondaryActionText) {
              <button type="button" (click)="onConfirmTwo()" class="secondary">
                {{ secondaryActionText }}
              </button>
            }
            @if (primaryActionText) {
              <button type="button" (click)="onConfirmOne()" class="primary">
                {{ primaryActionText }}
              </button>
            }
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    /* The same card as the confirm and cadence dialogs: 20px serif title, 13.5px body, pill actions. */
    .action-modal {
      position: relative;
      display: grid;
      width: min(100%, 24.5rem);
      gap: .875rem;
      padding: 1.625rem;
      border-radius: var(--radius-sheet);
      background: var(--overlay-color);
      box-shadow: var(--overlay-shadow);
      color: var(--text-color);
    }

    h2 {
      display: flex;
      align-items: center;
      gap: .5rem;
      margin: 0;
      padding-right: 1.75rem;
      color: var(--brand-ink);
      font-family: var(--font-family-reading);
      font-size: 1.25rem;
      font-weight: 600;
      line-height: 1.35;
    }

    p {
      margin: 0;
      color: var(--subhead-color);
      font-size: 13.5px;
      line-height: 1.6;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: .625rem;
      margin-top: .25rem;
    }

    .actions button {
      min-height: 2.625rem;
      padding: .5625rem 1.125rem;
      border: 1px solid var(--control-border-color);
      border-radius: 9999px;
      cursor: pointer;
      color: var(--text-color);
      font-size: 13.5px;
      font-weight: 600;
    }

    .actions .close {
      margin-right: auto;
      padding-inline: 0;
      border-color: transparent;
      color: var(--subhead-color);
    }

    .actions .secondary:hover {
      border-color: var(--text-color);
    }

    .actions .primary {
      border-color: transparent;
      background: var(--action-color);
      color: var(--on-brand-color);
    }

    .actions .primary:hover {
      background: var(--action-hover);
    }

    /* The corner button closes it too, so a phone gives the row to the two actions. */
    @media (max-width: 640px) {
      .actions .close {
        display: none;
      }

      .actions button {
        flex: 1 1 auto;
      }
    }
  `]
})
export class ActionModalComponent {
  @Input() isVisible = false;
  @Input() title = '';
  @Input() message = '';
  @Input() primaryActionText?: string;
  @Input() secondaryActionText?: string;
  @Input() titleIcon?: string;

  @Output() closed = new EventEmitter<void>();
  @Output() primaryAction = new EventEmitter<void>();
  @Output() secondaryAction = new EventEmitter<void>();

  onClose() {
    this.closed.emit();
  }

  onBackdropPointerDown(event: PointerEvent) {
    if (event.target === event.currentTarget) {
      this.onClose();
    }
  }

  onConfirmOne() {
    this.onClose();
    this.primaryAction.emit();
  }

  onConfirmTwo() {
    this.onClose();
    this.secondaryAction.emit();
  }

  @HostListener('document:keydown.escape')
  handleEscapeKey() {
    if (this.isVisible) {
      this.onClose();
    }
  }
}
