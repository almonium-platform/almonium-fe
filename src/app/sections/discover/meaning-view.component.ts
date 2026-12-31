import {DefinitionTranslationComponent} from './definition-translation.component';
import {NgTemplateOutlet} from '@angular/common';
import {ChangeDetectionStrategy, Component, input, output} from '@angular/core';
import {DiscoverSense} from './discover.service';
import {partOfSpeechLabel} from './entry-shape';
import {MeaningModeComponent} from './meaning-mode.component';
import {MeaningView} from './meaning-view';
import {translationLine} from './translation-line';

@Component({
  selector: 'app-meaning-view',
  imports: [DefinitionTranslationComponent, MeaningModeComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './meaning-view.component.html',
  styleUrl: './meaning-view.component.less',
})
export class MeaningViewComponent {
  readonly view = input.required<MeaningView>();
  readonly interactive = input(false);
  readonly selection = input<DiscoverSense>();
  readonly numbers = input<Map<number, number>>();
  readonly changeMode = output<boolean>();
  readonly signIn = output<void>();
  readonly openSense = output<DiscoverSense>();
  protected readonly missingDefinition = $localize`No definition available`;
  protected readonly partOfSpeechLabel = partOfSpeechLabel;
  protected readonly line = translationLine;
}
