import {ChangeDetectionStrategy, Component, input} from '@angular/core';
import {DiscoverWanted} from './discover.service';

@Component({
  selector: 'app-entry-draft',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (wanted(); as status) {
      @if (status.state === 'WRITING' && status.draft?.senses?.length) {
        <div class="draft" aria-live="off">
          <strong i18n>Draft preview</strong>
          @for (sense of status.draft!.senses; track $index) {
            <p>{{ sense.definition }}@if (sense.example) {<em>{{ sense.example }}</em>}</p>
          }
        </div>
      }
    }
  `,
  styles: [`
    .draft { display: grid; gap: .65rem; margin-block: .75rem; overflow-wrap: anywhere; }
    strong { font-size: .85em; }
    p { margin: 0; }
    em { display: block; }
  `],
})
export class EntryDraftComponent {
  readonly wanted = input<DiscoverWanted | null>();
}
