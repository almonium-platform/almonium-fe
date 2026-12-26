import {ChangeDetectionStrategy, ChangeDetectorRef, Component, EventEmitter, Input, NgZone, OnDestroy, OnInit, Output, inject} from '@angular/core';
import {CatalogHit} from './catalog.model';
import {LiveCountdown, ReaderFreeNote, countryName, liveCountdown, readerFreeNote} from './public-domain-day';

/**
 * The day a work under copyright becomes free to read where the reader is (W6): a live countdown to midnight on
 * 1 January when that is under five years away, one line naming the date when it is further. "Tell me on the day"
 * is a want with a date attached: it joins the queue, and the reader hears when the book arrives.
 */
@Component({
  selector: 'app-unlock-countdown',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (note; as note) {
      <div class="unlock" [class.unlock--date]="note.kind === 'date'">
        <div class="unlock__when">
        @if (note.kind === 'live' && left; as left) {
          <span i18n class="unlock__label">Free to read in {{ country }} in</span>
          <div class="unlock__tiles" role="timer" [attr.aria-label]="timerLabel(left)">
            @if (!left.lastDay) {
              <div class="unlock__tile"><span class="unlock__number">{{ left.days }}</span><span i18n class="unlock__unit">{left.days, plural, =1 {day} other {days}}</span></div>
            }
            <div class="unlock__tile"><span class="unlock__number">{{ left.hours }}</span><span i18n class="unlock__unit">{left.hours, plural, =1 {hour} other {hours}}</span></div>
            <div class="unlock__tile"><span class="unlock__number">{{ left.minutes }}</span><span i18n class="unlock__unit">{left.minutes, plural, =1 {minute} other {minutes}}</span></div>
            <div class="unlock__tile"><span class="unlock__number">{{ left.seconds }}</span><span i18n class="unlock__unit">{left.seconds, plural, =1 {second} other {seconds}}</span></div>
          </div>
        } @else {
          <span i18n class="unlock__label">Free to read in {{ country }} from 1 January {{ note.year }}.</span>
        }
        <span class="unlock__note">
          @if (note.kind === 'live') { <ng-container i18n>On 1 January {{ note.year }}.</ng-container>&ngsp; }
          @if (freeIn.length > 0) { <ng-container i18n>It’s already free in {{ freeIn }}.</ng-container> }
        </span>
        </div>
        <span class="unlock__actions">
          @if (wanted) {
            <button i18n type="button" class="want-button want-button--wanted" [attr.aria-pressed]="true" [disabled]="busy" (click)="toggled.emit()">✓ We’ll tell you on 1 January</button>
          } @else {
            <button i18n type="button" class="want-button want-button--solid" [attr.aria-pressed]="false" [disabled]="busy" (click)="toggled.emit()">Tell me on the day</button>
          }
          <button i18n type="button" class="catalog-link" [attr.aria-expanded]="mapOpen" (click)="whereFree.emit()">Where it’s free</button>
        </span>
      </div>
    }
  `,
  styles: `
    :host { display: contents; }
    .unlock { display: flex; width: 100%; max-width: 32rem; flex-direction: column; align-items: flex-start; gap: 1.125rem; margin-top: .75rem; container-type: inline-size; }
    /* The day on a grey block (W6): plain numbers in the reading face, the running one in raspberry. On the work's
       own page (W17) the page has drawn the block already, buttons and all. */
    .unlock__when { display: flex; box-sizing: border-box; width: 100%; flex-direction: column; gap: .875rem; padding: 1.25rem 1.375rem; border-radius: var(--radius-block); background: var(--page-ground); }
    .unlock--date { gap: .75rem; }
    .unlock--date .unlock__when { gap: .25rem; padding: 0; background: transparent; }
    :host-context(.work-block) .unlock { max-width: none; margin-top: 0; }
    :host-context(.work-block) .unlock__when { padding: 0; background: transparent; }
    .unlock__label { color: var(--subhead-color); font-size: .8125rem; font-weight: 500; }
    .unlock__tiles { display: grid; grid-auto-columns: minmax(0, 1fr); grid-auto-flow: column; gap: .625rem; }
    .unlock__tile { display: flex; min-width: 0; flex-direction: column; gap: .125rem; }
    .unlock__number { color: var(--text-color); font-family: var(--font-family-reading); font-size: 2.75rem; font-variant-numeric: tabular-nums; font-weight: 600; line-height: 1.05; }
    .unlock__tile:last-child .unlock__number { color: var(--dark-raspberry); }
    .unlock__unit { color: var(--metadata-color); font-size: .75rem; }
    .unlock__note { max-width: 60ch; color: var(--subhead-color); font-size: .8125rem; line-height: 1.55; }
    .unlock__actions { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem 1.125rem; }
    .want-button { padding: .5625rem 1.1875rem; border: 1px solid color-mix(in srgb, var(--dark-raspberry) 45%, var(--card-color)); border-radius: 999px; background: transparent; color: var(--dark-raspberry); cursor: pointer; font: 600 .875rem/1.3 var(--font-family-ui); white-space: nowrap; }
    .want-button--solid { border-color: var(--dark-raspberry); background: var(--dark-raspberry); color: var(--on-brand-color); }
    .want-button--solid:hover { border-color: var(--brand-primary); background: var(--brand-primary); }
    .want-button--wanted:hover { background: var(--state-selected); }
    .want-button:disabled { cursor: wait; opacity: .6; }
    @container (max-width: 20rem) { .unlock__when { padding: 1rem; } .unlock__number { font-size: 1.75rem; } }
    .catalog-link { padding: 0; border: 0; background: transparent; color: var(--dark-raspberry); cursor: pointer; font: inherit; font-size: .8125rem; font-weight: 500; }
    .catalog-link:hover { text-decoration: underline; }
  `,
})
export class UnlockCountdownComponent implements OnInit, OnDestroy {
  private zone = inject(NgZone);
  private changes = inject(ChangeDetectorRef);
  /** The protected best hit; the component shows nothing unless the server named the reader's year. */
  @Input({required: true}) hit!: CatalogHit;
  @Input() wanted = false;
  @Input() busy = false;
  @Input() mapOpen = false;
  /** "Tell me on the day" tapped, or tapped again to take it back: the parent owns the want. */
  @Output() readonly toggled = new EventEmitter<void>();
  @Output() readonly whereFree = new EventEmitter<void>();
  /** The clock the countdown reads; tests set it. */
  now: () => Date = () => new Date();
  protected left: LiveCountdown | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  ngOnInit(): void {
    this.tick();
    // The tick runs outside Angular so a second's change does not walk the whole page; only this card is marked.
    this.zone.runOutsideAngular(() => {
      this.timer = setInterval(() => this.tick(), 1000);
    });
  }

  ngOnDestroy(): void {
    if (this.timer !== null) clearInterval(this.timer);
  }

  protected get note(): ReaderFreeNote | null {
    return readerFreeNote(this.hit.readerFreeFrom, this.now());
  }

  protected get country(): string {
    return this.hit.readerCountry ? countryName(this.hit.readerCountry) : $localize`your country`;
  }

  /** "the United States, Canada and India": up to three, named in the reader's language. */
  protected get freeIn(): string {
    const names = this.hit.freeIn.map(code => countryName(code));
    if (names.length <= 1) return names[0] ?? '';
    return $localize`${names.slice(0, -1).join(', ')}:names: and ${names[names.length - 1]}:last:`;
  }

  protected timerLabel(left: LiveCountdown): string {
    return $localize`${left.days}:days: days, ${left.hours}:hours: hours, ${left.minutes}:minutes: minutes and ${left.seconds}:seconds: seconds`;
  }

  /** Public so a test can advance the clock without waiting a second. */
  tick(): void {
    const note = this.note;
    const next = note?.kind === 'live' ? liveCountdown(note.year, this.now()) : null;
    const changed = JSON.stringify(next) !== JSON.stringify(this.left);
    this.left = next;
    if (changed) this.changes.markForCheck();
  }
}
