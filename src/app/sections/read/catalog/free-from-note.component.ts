import {ChangeDetectionStrategy, Component, Input} from '@angular/core';
import {FreeFromNote} from './public-domain-day';

/**
 * One line about a work's public domain day, worded in one place for every screen that shows it: "Free in 84 days"
 * when it is next 1 January (in raspberry, as the countdowns are), "Free on 1 January 2047 ·
 * in 21 years" when later, "Free since 1 January" for a work that turned free this year. `muted` drops the
 * colour for a list where every row counts down to the same day.
 */
@Component({
  selector: 'app-free-from-note',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (note; as note) {
      @switch (note.kind) {
        @case ('countdown') {
          <span class="free-note" [class.free-note--soon]="!muted"><ng-container i18n>{note.days, plural, =0 {Free today} =1 {Free tomorrow} other {Free in {{ note.days }} days}}</ng-container></span>
        }
        @case ('later') {
          <span class="free-note"><ng-container i18n>Free on 1 January {{ note.year }}</ng-container> · <ng-container i18n>{note.years, plural, =1 {in a year} other {in {{ note.years }} years}}</ng-container></span>
        }
        @case ('freeSince') {
          <span i18n class="free-note">Free since 1 January</span>
        }
      }
    }
  `,
  styles: `
    :host { display: contents; }
    .free-note { color: var(--subhead-color); font-size: .75rem; white-space: nowrap; }
    .free-note--soon { color: var(--dark-raspberry); font-weight: 500; }
  `,
})
export class FreeFromNoteComponent {
  @Input() note: FreeFromNote | null = null;
  @Input() muted = false;
}
