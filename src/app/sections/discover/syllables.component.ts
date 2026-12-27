import {ChangeDetectionStrategy, Component, input} from '@angular/core';
import type {WrittenSyllable} from './entry-details';

@Component({
  selector: 'app-syllables',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `@for (part of parts(); track $index) {@if (!$first) {·}<span [class]="part.stress">{{ part.text }}</span>}`,
  styles: `
    :host { font: 400 15px/1.35 var(--font-family); color: var(--subhead-color); white-space: normal; overflow-wrap: anywhere; }
    .primary { color: var(--brand-primary); font-weight: 700; }
    .secondary { color: var(--text-color); font-weight: 500; }
  `,
})
export class SyllablesComponent {
  readonly parts = input.required<WrittenSyllable[]>();
}
