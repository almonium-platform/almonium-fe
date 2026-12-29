import {ChangeDetectionStrategy, Component, computed, signal} from '@angular/core';
import {RouterLink} from '@angular/router';
import {PARALLEL_MODES, ParallelMode, parallelModeLabel} from '../../read/parallel-mode.type';

type Character = 'krempe' | 'waldman';

interface TextPart {
  text: string;
  character?: Character;
}

interface Unit {
  source: TextPart[];
  companion: string;
}

/**
 * The reader in miniature, to try before opening a book: five aligned units of Frankenstein,
 * Chapter IV, with the German edition, both copied from the library, in the reader's three modes.
 * Nothing is fetched, so the first screen stays static. Below 690px the reader offers no columns:
 * the stylesheet shows On demand there, so the prerendered page needs no script to be right.
 */
@Component({
  selector: 'app-landing-reader',
  imports: [RouterLink],
  templateUrl: './landing-reader.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './landing-reader.component.less',
})
export class LandingReaderComponent {
  protected readonly modes = PARALLEL_MODES.map(mode => ({mode, label: parallelModeLabel(mode)}));
  protected readonly mode = signal<ParallelMode>(
    typeof matchMedia === 'function' && matchMedia('(max-width: 690px)').matches ? 'demand' : 'side');
  /** The unit lit on both sides, or opened under itself in On demand. */
  protected readonly selected = signal<number | null>(1);
  protected readonly character = signal<Character>('krempe');

  protected readonly units: Unit[] = [
    {
      source: [{text: 'I attended the lectures, and cultivated the acquaintance, of the men of science of the university;'}],
      companion: 'Ich besuchte die Vorlesungen der Naturwissenschaftler an der Universität und pflegte ihre Bekanntschaft;',
    },
    {
      source: [
        {text: 'and I found even in '},
        {text: 'M. Krempe', character: 'krempe'},
        {text: ' a great deal of sound sense and real information,'},
      ],
      companion: 'und selbst bei Herrn Krempe fand ich viel gesunden Menschenverstand und gründliches Wissen,',
    },
    {
      source: [{text: 'combined, it is true, with a repulsive physiognomy and manners,'}],
      companion: 'zwar verbunden mit einem abstoßenden Äußeren und ebensolchen Umgangsformen,',
    },
    {
      source: [{text: 'but not on that account the less valuable.'}],
      companion: 'doch deshalb nicht weniger wertvoll.',
    },
    {
      source: [{text: 'In '}, {text: 'M. Waldman', character: 'waldman'}, {text: ' I found a true friend.'}],
      companion: 'In Herrn Waldman fand ich einen wahren Freund.',
    },
  ];

  protected readonly hint = computed(() => {
    switch (this.mode()) {
      case 'side': return $localize`Click a sentence to light its counterpart.`;
      case 'demand': return $localize`Tap a sentence to open its companion under it.`;
      case 'inline': return $localize`Every sentence followed by its companion, in smaller grey.`;
    }
  });

  protected readonly note = computed(() => this.character() === 'krempe'
    ? {name: 'M. Krempe', text: $localize`The professor of natural philosophy who tells Victor that his earlier reading was a waste of time.`}
    : {name: 'M. Waldman', text: $localize`The chemistry professor Victor encounters at university.`});

  protected toggle(unit: number): void {
    this.selected.update(current => current === unit ? null : unit);
  }
}
