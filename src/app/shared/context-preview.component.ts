import {ChangeDetectionStrategy, Component, computed, input, linkedSignal} from '@angular/core';
import {ContextMark, contextPreview} from './context-preview';

@Component({
  selector: 'app-context-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <q dir="auto">@for (part of expanded() ? quote().full : quote().preview; track $index) {@if (part.hit) {<mark>{{ part.text }}</mark>} @else {{{ part.text }}}}</q>
    @if (quote().preview !== quote().full) {
      <button type="button" [attr.aria-expanded]="expanded()" (click)="expanded.set(!expanded())">
        @if (expanded()) {<span i18n>Show less</span>} @else {<span i18n>Full context</span>}
      </button>
    }
  `,
  styles: `
    :host { display:block; overflow-wrap:anywhere }
    q { quotes:auto }
    mark { padding:0 3px; border-radius:3px; background:var(--parallel-tint); color:var(--dark-raspberry) }
    button { display:block; border:0; background:none; color:var(--link-color); padding:.4rem 0; cursor:pointer; font:600 .8125rem/1.4 var(--font-family-ui) }
    button:hover { text-decoration:underline; text-underline-offset:.2em }
  `,
})
export class ContextPreviewComponent {
  readonly text = input.required<string>();
  readonly entry = input.required<string>();
  readonly wordStart = input<number>();
  readonly marks = input<ContextMark[]>();
  protected readonly quote = computed(() => contextPreview(this.text(), this.entry(), this.wordStart(), this.marks()));
  protected readonly expanded = linkedSignal({source: this.quote, computation: () => false});
}
