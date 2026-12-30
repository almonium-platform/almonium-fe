import {EmblemComponent} from '../emblem/emblem.component';
import {ContextPreviewComponent} from '../context-preview.component';
import {DatePipe} from '@angular/common';
import {ChangeDetectionStrategy, ChangeDetectorRef, Component, inject, Input, OnChanges, OnDestroy} from '@angular/core';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {Subscription} from 'rxjs';
import {EncountersService, WordEvent} from './encounters.service';

@Component({
  selector: 'app-word-history',
  imports: [EmblemComponent, ContextPreviewComponent, DatePipe],
  changeDetection: ChangeDetectionStrategy.Eager,
  template: `
    <button type="button" [attr.aria-expanded]="open" (click)="toggle()">
      <span aria-hidden="true">{{open ? '−' : '+'}}</span> <span i18n>Word history</span>
    </button>
    @if (open) {
      @if (focus) {
        <div><button type="button" (click)="select('')" i18n>All words</button> · <strong dir="auto">{{focus}}</strong></div>
      }
      <ol>
        @for (row of rows; track row.id) {
          <li>
            <time [attr.datetime]="row.at">{{ row.at | date:'medium' }}</time>
            @if (!entry && !focus) { <button type="button" dir="auto" (click)="select(row.entry)">{{row.entry}}</button> · }
            <strong>{{label(row)}}</strong> · {{sources[row.source]}}
            @if (row.bookTitle) {
              <div dir="auto">{{row.bookTitle}} @if (row.chapter !== null && row.chapter !== undefined) {<span i18n> · Chapter {{row.chapter}}</span>}</div>
            }
            @if (row.context) {<app-context-preview [text]="row.context" [entry]="row.entry" />}
          </li>
        }
      </ol>
      @if (loading) { <app-emblem role="status" size="1.25rem" [looped]="true" label="Loading history" i18n-label /> }
      @else if (failed) { <button type="button" (click)="load()" i18n>History unavailable. Try again</button> }
      @else if (!rows.length) { <p i18n>No encounters yet.</p> }
      @else if (more) { <button type="button" (click)="load()" i18n>Show earlier encounters</button> }
    }
  `,
  styles: `
    :host { display:block; text-align:start; font: .82rem/1.5 var(--font-family-ui); color:var(--text-color); overflow-wrap:anywhere }
    button { display:inline-flex; align-items:center; gap:.4rem; min-height:44px; cursor:pointer; border:0; background:none; font:inherit; font-weight:600; color:var(--link-color); padding:.6rem 0 }
    li button { padding:0; min-height:0; text-decoration:underline; text-underline-offset:.2em }
    button:hover { color: var(--brand-hover); }
    ol { margin:0; padding:0; list-style:none; max-height:20rem; overflow:auto }
    li { position:relative; padding:.65rem .35rem .65rem 1.2rem; border-top:1px solid var(--hairline-color) }
    li::before { content:""; position:absolute; left:.2rem; top:1rem; width:.42rem; height:.42rem; border-radius:50%; background:var(--link-color) }
    time, app-context-preview { display:block; color:var(--subhead-color) }
    time { font-size:.74rem }
    app-context-preview { margin-top:.25rem; font-style:italic }
  `,
})
export class WordHistoryComponent implements OnChanges, OnDestroy {
  @Input() entry = '';
  @Input({required: true}) language = '';
  @Input() revision = 0;
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly encounters = inject(EncountersService);
  private request?: Subscription;
  protected focus = '';
  protected open = false;
  protected loading = false;
  protected failed = false;
  protected more = false;
  protected rows: WordEvent[] = [];
  protected readonly sources = {ALMO: $localize`Almo`, DISCOVER: $localize`Discover`, READER: $localize`Reader`,
    REVIEW: $localize`Review`, COLLECTION: $localize`Collection`};

  constructor() {
    this.encounters.changes.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.open) this.load(true);
    });
  }

  protected select(word: string): void {
    this.focus = word;
    this.load(true);
  }

  ngOnChanges(): void {
    this.focus = '';
    this.request?.unsubscribe();
    this.rows = [];
    if (this.open) this.load();
  }

  ngOnDestroy(): void { this.request?.unsubscribe(); }

  protected toggle(): void {
    this.open = !this.open;
    if (this.open) this.load(true);
  }

  protected load(reset = false): void {
    this.request?.unsubscribe();
    if (reset) this.rows = [];
    this.loading = true;
    this.failed = false;
    this.request = this.encounters.history(this.language, this.focus || this.entry, this.rows.length).subscribe({
      next: page => {
        this.rows.push(...page.events);
        this.more = page.more;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: () => { this.failed = true; this.loading = false; this.cdr.markForCheck(); },
    });
  }

  protected label(row: WordEvent): string {
    switch (row.kind) {
      case 'INSPECTED': return $localize`Looked up`;
      case 'DISPLAYED': return $localize`Shown on screen`;
      case 'TRANSLATED': return $localize`Requested translation`;
      case 'SAVED': return $localize`Saved to review`;
    }
    switch (row.outcome) {
      case 'CORRECT': return row.intent === 'UNDERSTAND' ? $localize`Recalled the meaning` : $localize`Recalled the word`;
      case 'RECOVERED_WITH_HINT': return $localize`Recalled with a hint`;
      case 'CONFUSED': return row.confusedWith ? $localize`Confused with ${row.confusedWith}` : $localize`Confusion`;
      case 'TYPO_CORRECTION': return $localize`Marked as a mistype`;
      default: return $localize`Missed or revealed`;
    }
  }
}
