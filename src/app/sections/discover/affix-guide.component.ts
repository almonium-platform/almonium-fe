import {LoadingIndicatorComponent} from '../../shared/loading-indicator/loading-indicator.component';
import {NgTemplateOutlet} from '@angular/common';
import {ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, inject, input, signal, viewChild} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {catchError, of, startWith, switchMap} from 'rxjs';
import {LanguageCode} from '../../models/language.enum';
import {DiscoverService} from './discover.service';
import {affixIn, matchingGuides} from './affixes';

@Component({
  selector: 'app-affix-guide',
  imports: [LoadingIndicatorComponent, NgTemplateOutlet, RouterLink],
  templateUrl: './affix-guide.component.html',
  styleUrl: './affix-guide.component.less',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AffixGuideComponent {
  readonly language = input.required<LanguageCode>();
  readonly form = input<string | null>(null);
  readonly word = input<string | null>(null);
  private readonly service = inject(DiscoverService);
  protected readonly attempt = signal(0);
  private readonly request = computed(() => ({language: this.language(), attempt: this.attempt(), word: this.word()}));
  protected readonly catalogue = toSignal(toObservable(this.request).pipe(
    switchMap(({language, word}) => word ? of([]) : this.service.affixes(language).pipe(startWith(undefined), catchError(() => of(null)))),
  ));
  protected readonly selected = computed(() => matchingGuides(this.catalogue() ?? [], this.form()));
  protected readonly groups = computed(() => {
    const entries = this.catalogue() ?? [];
    return [
      {title: $localize`Prefixes`, entries: entries.filter(entry => entry.kind === 'prefix')},
      {title: $localize`Suffixes`, entries: entries.filter(entry => entry.kind === 'suffix')},
      {title: $localize`Circumfixes`, entries: entries.filter(entry => entry.kind === 'circumfix')},
    ].filter(group => group.entries.length);
  });
  protected readonly examples = toSignal(toObservable(this.request).pipe(
    switchMap(({language, word}) => word ? this.service.formations(language, word).pipe(
      startWith([]), catchError(() => of([])),
    ) : of([])),
  ));
  private readonly firstGuide = viewChild<ElementRef<HTMLElement>>('guide');

  constructor() {
    // A link at the foot of a long index can replace the guide far above the viewport.
    afterRenderEffect(() => {
      if (!this.form()) return;
      const guide = this.firstGuide()?.nativeElement;
      if (guide && guide.getBoundingClientRect().top < 0) {
        guide.scrollIntoView({block: 'start'});
        guide.focus({preventScroll: true});
      }
    });
  }

  protected readonly affixIn = affixIn;
  protected readonly path = computed(() => ['/discover', this.language().toLowerCase()]);
}
