import {ChangeDetectionStrategy, Component, input, output} from '@angular/core';

@Component({
  selector: 'app-meaning-mode',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
  <div class="modes" role="group" aria-label="Show meanings by" i18n-aria-label>
    <button type="button" [attr.aria-pressed]="!definitions()" (click)="changeMode.emit(false)" i18n>Translations</button>
    <button type="button" [attr.aria-pressed]="definitions()" (click)="changeMode.emit(true)" i18n>Definitions</button>
  </div>
  `,
  styles: `
    :host { display: block; }
    button { cursor: pointer; background: transparent; border: 0; }
    .modes { display: inline-flex; flex-wrap: wrap; margin: .85rem 0 .4rem; padding: 3px; background: var(--state-hover); border-radius: 1.2rem; }
    .modes button { padding: .5rem .8rem; font: 600 .8125rem var(--font-family-ui); border-radius: 1rem; color: var(--subhead-color); }
    .modes button[aria-pressed=true] { background: var(--card-color); color: var(--link-color); box-shadow: 0 1px 3px #0002; }
  `,
})
export class MeaningModeComponent {
  readonly definitions = input.required<boolean>();
  readonly changeMode = output<boolean>();
}
