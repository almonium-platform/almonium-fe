import {NgTemplateOutlet} from '@angular/common';
import {ChangeDetectionStrategy, Component, computed, inject, input, signal} from '@angular/core';
import {toObservable, toSignal} from '@angular/core/rxjs-interop';
import {RouterLink} from '@angular/router';
import {catchError, of, startWith, switchMap} from 'rxjs';
import {LanguageCode} from '../../models/language.enum';
import {DiscoverService} from './discover.service';
import {affixIn, formations} from './affixes';

@Component({
  selector: 'app-affix-guide',
  imports: [NgTemplateOutlet, RouterLink],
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
  private readonly request = computed(() => ({language: this.language(), attempt: this.attempt()}));
  protected readonly catalogue = toSignal(toObservable(this.request).pipe(
    switchMap(({language}) => this.service.affixes(language).pipe(startWith(undefined), catchError(() => of(null)))),
  ));
  protected readonly selected = computed(() => this.catalogue()?.find(entry => entry.form === this.form()));
  protected readonly prefixes = computed(() => this.catalogue()?.filter(entry => entry.kind === 'prefix') ?? []);
  protected readonly suffixes = computed(() => this.catalogue()?.filter(entry => entry.kind === 'suffix') ?? []);
  protected readonly examples = computed(() => formations(this.catalogue() ?? [], this.word() ?? ''));
  protected readonly affixIn = affixIn;
  protected readonly path = computed(() => ['/discover', this.language().toLowerCase()]);
}
