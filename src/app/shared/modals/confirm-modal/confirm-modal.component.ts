import {Component, EventEmitter, HostListener, Input, OnChanges, OnDestroy, Output, SimpleChanges, ChangeDetectionStrategy} from '@angular/core';
import {DismissButtonComponent} from "../elements/dismiss-button/dismiss-button.component";

@Component({
  selector: 'app-confirm-modal',
  imports: [
    DismissButtonComponent
  ],
  styleUrls: ['./confirm-modal.component.less'],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    @if (isVisible) {
      <div
        class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[rgba(44,37,48,0.75)]"
        (pointerdown)="onBackdropPointerDown($event)"
      >
        <div
          [class.fade-slide-in]="isVisible"
          [class.fade-slide-out]="fadeOutAnimating"
          class="confirm-modal-surface"
        >
          <app-dismiss-button (closed)="onClose()"/>
          <h2 class="confirm-modal-title">{{ title }}</h2>
          <p class="confirm-modal-copy">{{ message }}</p>
          @if (note) {
            <p class="confirm-modal-copy confirm-modal-note">{{ note }}</p>
          }
          @if (confirmationWord) {
            <label i18n class="confirm-modal-label">
              Type <strong>{{ confirmationWord }}</strong> to confirm
              <input
                type="text"
                class="confirmation-input"
                [value]="confirmationValue"
                (input)="confirmationValue = $any($event.target).value"
                [attr.aria-label]="confirmationInputLabel"
                autocomplete="off"
              />
            </label>
          }
          <div class="confirm-modal-actions">
            <button (click)="onClose()" class="confirm-modal-cancel">
              {{ cancelText }}
            </button>
            <button
              (click)="onConfirm()"
              [disabled]="isButtonDisabled"
              class="confirm-modal-confirm"
              [class.danger]="tone === 'danger'"
            >
              {{ isButtonDisabled ? proceedInLabel : confirmText }}
            </button>
          </div>
        </div>
      </div>
    }
  `
})
export class ConfirmModalComponent implements OnChanges, OnDestroy {
  @Input() isVisible = false;
  @Input() title = '';
  @Input() message = '';
  /**
   * A second line in the same body grey, for something the reader deserves to know before they commit. It stays
   * inside the step: information a member is owed is not a reason to raise a second modal at them.
   */
  @Input() note = '';
  @Input() confirmText = '';
  /** The way out. It is worth naming what staying means when "Cancel" would sit next to "Cancel subscription". */
  @Input() cancelText = $localize`Cancel`;
  @Input() useCountdown = false;
  @Input() confirmationWord = '';
  /**
   * Danger paints the commit button red; a reversible action takes the raspberry one. Neither carries an
   * alert icon: the title and the red button say it (design B4, H6).
   */
  @Input() tone: 'danger' | 'default' = 'danger';

  @Output() closed = new EventEmitter<void>();
  @Output() confirm = new EventEmitter<void>();

  fadeOutAnimating = false;
  countdown = 5;
  countdownDisabled = true;
  confirmationValue = '';
  intervalId?: ReturnType<typeof setInterval>;
  closeTimeout?: ReturnType<typeof setTimeout>;

  ngOnChanges(changes: SimpleChanges) {
    if (changes['isVisible']?.currentValue === true) {
      this.confirmationValue = '';
      if (this.useCountdown) {
        this.resetCountdown();
      } else {
        this.countdownDisabled = false;
      }
    } else if (changes['isVisible']?.currentValue === false) {
      this.clearCountdown();
    }
  }

  resetCountdown() {
    this.clearCountdown();
    this.countdown = 5;
    this.countdownDisabled = true;

    this.intervalId = setInterval(() => {
      this.countdown--;

      if (this.countdown === 0) {
        this.countdownDisabled = false;
        this.clearCountdown();
      }
    }, 1000);
  }

  clearCountdown() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = undefined;
    }
  }

  get confirmationInputLabel(): string {
    return $localize`Type ${this.confirmationWord}:word: to confirm`;
  }

  get proceedInLabel(): string {
    return $localize`Proceed in ${this.countdown}:seconds:`;
  }

  get isButtonDisabled(): boolean {
    return this.countdownDisabled
      || (!!this.confirmationWord && this.confirmationValue.trim() !== this.confirmationWord);
  }

  onBackdropPointerDown(event: PointerEvent) {
    if (event.target === event.currentTarget) {
      this.onClose();
    }
  }

  onClose() {
    this.clearCountdown();
    this.fadeOutAnimating = true;
    clearTimeout(this.closeTimeout);
    this.closeTimeout = setTimeout(() => {
      this.closed.emit();
      this.fadeOutAnimating = false;
    }, 200); // Match animation duration in milliseconds
  }

  onConfirm() {
    this.confirm.emit();
    this.onClose();
  }

  ngOnDestroy() {
    this.clearCountdown();
    clearTimeout(this.closeTimeout);
  }

  @HostListener('document:keydown.escape')
  handleEscapeKey() {
    if (this.isVisible) {
      this.onClose();
    }
  }
}
