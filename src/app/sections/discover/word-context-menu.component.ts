import {ChangeDetectionStrategy, Component, ElementRef, OnChanges, inject, input, output, signal, viewChild} from '@angular/core';
import {DiscoverSense} from './discover.service';
import {translationLine} from './translation-line';
import {WordContextActionComponent} from './word-context-action.component';

@Component({
  selector: 'app-word-context-menu',
  imports: [WordContextActionComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(keydown.escape)': 'escape($event)',
    '(document:pointerdown)': 'dismissOutside($event)',
    '(document:focusin)': 'dismissOutside($event)',
  },
  template: `
    <div>
      <button #trigger class="trigger" type="button" i18n-aria-label aria-label="More word actions"
              i18n-title title="More word actions" [attr.aria-expanded]="open()"
              (click)="open() ? close() : open.set(true)">
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="currentColor">
          <circle cx="4" cy="10" r="1.7"/><circle cx="10" cy="10" r="1.7"/><circle cx="16" cy="10" r="1.7"/>
        </svg>
      </button>
      @if (open()) {
        <div class="actions">
          @if (match() || unmatched()) {
            <button type="button" (click)="showResult.set(true)" i18n>Check meaning in context</button>
            @if (showResult()) {
              <div role="status">
                @if (match(); as sense) {
                  <strong i18n>In this sentence</strong>
                  <div dir="auto">{{ sense.definition || line(sense.translations) }}</div>
                } @else {
                  <span i18n>No exact meaning found in this context.</span>
                }
              </div>
            }
          } @else {
            <app-word-context-action [target]="target()" [secondary]="true" [exhausted]="exhausted()"
                                     (signIn)="signIn.emit()" (resolve)="resolve.emit()" />
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host { position: relative; flex: none; align-self: center; }
    button { padding: 0; border: none; background: transparent; color: var(--link-color); cursor: pointer; font: inherit; font-weight: 600; text-align: start; }
    .trigger { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; color: var(--metadata-color); }
    .trigger:hover, .trigger[aria-expanded=true] { background: var(--state-hover); color: var(--link-color); }
    .actions { position: absolute; z-index: 5; inset-inline-end: 0; top: 100%; padding: .4rem 1rem; width: max-content;
      max-width: min(15rem, 60vw); background: var(--card-color); box-shadow: var(--overlay-shadow);
      border: 1px solid var(--hairline-color); border-radius: var(--radius-block); font: .85rem/1.45 var(--font-family-ui); overflow-wrap: anywhere; }
    .actions button { min-height: 44px; }
    [role=status] { padding-bottom: .5rem; color: var(--text-color); text-align: left; }
  `,
})
export class WordContextMenuComponent implements OnChanges {
  protected readonly line = translationLine;
  readonly target = input.required<{entry: string}>();
  readonly match = input<DiscoverSense>();
  readonly unmatched = input(false);
  readonly exhausted = input(false);
  readonly signIn = output<void>();
  readonly resolve = output<void>();
  protected readonly open = signal(false);
  protected readonly showResult = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');

  ngOnChanges(): void {
    this.close();
  }

  protected escape(event: Event): void {
    if (!this.open()) return;
    event.stopPropagation();
    this.close();
    this.trigger().nativeElement.focus();
  }

  protected dismissOutside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.close();
  }

  protected close(): void {
    this.open.set(false);
    this.showResult.set(false);
  }
}
