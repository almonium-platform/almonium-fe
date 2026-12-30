import {Component, Input, ChangeDetectionStrategy} from '@angular/core';
import {EmblemComponent} from '../../../shared/emblem/emblem.component';
import {ParallelMode} from '../parallel-mode.type';

/**
 * The bar's companion button (L10): the same shape as Contents and Words. Two grey columns and the
 * word while no companion is open; the current mode's diagram and the companion's code while one is.
 */
@Component({
  selector: 'app-parallel-translation',
  templateUrl: './parallel-translation.component.html',
  imports: [EmblemComponent],
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./parallel-translation.component.less']
})
export class ParallelTranslationComponent {
  @Input() loading = false;
  /** The open companion's language code, or null while reading one edition alone. */
  @Input() code: string | null = null;
  @Input() mode: ParallelMode = 'demand';
  /** What the button says to a pointer or a screen reader while a companion is open. */
  @Input() label: string | null = null;
  @Input() expanded = false;

  protected readonly closedLabel = $localize`Companion`;
}
